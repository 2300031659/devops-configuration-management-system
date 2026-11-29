from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
from typing import Any
from datetime import datetime, timezone
import json
import os
import yaml

app = FastAPI(
    title="DevOps Configuration Management System",
    description="YAML-based configuration management API with version history and rollback",
    version="1.1.0"
)

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration and version-history directories
BASE_DIR = Path(__file__).parent
CONFIG_DIR = BASE_DIR / "configurations"
HISTORY_DIR = BASE_DIR / "configuration_history"

# Available environments
ENVIRONMENTS = ["development", "testing", "production"]


def get_config_path(environment: str) -> Path:
    """Return the YAML path for a supported environment."""
    if environment not in ENVIRONMENTS:
        raise HTTPException(status_code=404, detail="Environment not found")

    file_path = CONFIG_DIR / f"{environment}.yaml"

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Configuration file not found")

    return file_path


def get_environment_history_dir(environment: str) -> Path:
    """Return the history folder for a supported environment."""
    if environment not in ENVIRONMENTS:
        raise HTTPException(status_code=404, detail="Environment not found")

    return HISTORY_DIR / environment


def load_config(environment: str) -> dict[str, Any]:
    """Read and parse an environment YAML file."""
    file_path = get_config_path(environment)

    try:
        with file_path.open("r", encoding="utf-8") as file:
            config = yaml.safe_load(file)

        if not isinstance(config, dict):
            raise HTTPException(
                status_code=400,
                detail="Configuration must be a YAML object"
            )

        return config

    except yaml.YAMLError as exc:
        raise HTTPException(status_code=400, detail="Invalid YAML file") from exc


def validate_config(config: Any) -> list[str]:
    """Validate required configuration sections and field types."""
    errors = []

    if not isinstance(config, dict):
        return ["Configuration must be an object"]

    required_sections = ["environment", "application", "database", "deployment"]

    for section in required_sections:
        if section not in config:
            errors.append(f"Missing section: {section}")

    if errors:
        return errors

    # Environment validation
    env = config["environment"]

    if not isinstance(env, dict):
        errors.append("Environment must be an object")
    else:
        for field in ["name", "status", "host", "port"]:
            if field not in env:
                errors.append(f"Missing environment field: {field}")

        if "port" in env and (
            type(env["port"]) is not int or not 1 <= env["port"] <= 65535
        ):
            errors.append("Environment port must be between 1 and 65535")

    # Application validation
    application = config["application"]

    if not isinstance(application, dict):
        errors.append("Application must be an object")
    else:
        for field in ["name", "debug", "log_level"]:
            if field not in application:
                errors.append(f"Missing application field: {field}")

        if "debug" in application and type(application["debug"]) is not bool:
            errors.append("Debug must be true or false")

        if "log_level" in application:
            allowed_levels = ["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
            if application["log_level"] not in allowed_levels:
                errors.append("Invalid application log level")

    # Database validation
    database = config["database"]

    if not isinstance(database, dict):
        errors.append("Database must be an object")
    else:
        for field in ["host", "port", "name"]:
            if field not in database:
                errors.append(f"Missing database field: {field}")

        if "port" in database and (
            type(database["port"]) is not int or not 1 <= database["port"] <= 65535
        ):
            errors.append("Database port must be between 1 and 65535")

    # Deployment validation
    deployment = config["deployment"]

    if not isinstance(deployment, dict):
        errors.append("Deployment must be an object")
    else:
        for field in ["enabled", "replicas"]:
            if field not in deployment:
                errors.append(f"Missing deployment field: {field}")

        if "enabled" in deployment and type(deployment["enabled"]) is not bool:
            errors.append("Deployment enabled must be true or false")

        if "replicas" in deployment and (
            type(deployment["replicas"]) is not int or deployment["replicas"] < 1
        ):
            errors.append("Replicas must be a positive integer")

    return errors


def read_version_records(environment: str) -> list[dict[str, Any]]:
    """Read version JSON files for an environment."""
    history_dir = get_environment_history_dir(environment)
    if not history_dir.exists():
        return []

    records = []
    for version_file in history_dir.glob("version_*.json"):
        try:
            with version_file.open("r", encoding="utf-8") as file:
                record = json.load(file)
            if isinstance(record, dict) and "version" in record and "config" in record:
                records.append(record)
        except (json.JSONDecodeError, OSError):
            # Ignore an unreadable history record rather than breaking current config access.
            continue

    return sorted(records, key=lambda item: int(item["version"]))


def create_version(
    environment: str,
    config: dict[str, Any],
    note: str = "Configuration saved"
) -> dict[str, Any]:
    """Create the next immutable version snapshot."""
    history_dir = get_environment_history_dir(environment)
    history_dir.mkdir(parents=True, exist_ok=True)

    records = read_version_records(environment)
    next_version = max((int(item["version"]) for item in records), default=0) + 1

    record = {
        "version": next_version,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "note": note,
        "config": config
    }

    version_path = history_dir / f"version_{next_version:04d}.json"
    temporary_path = version_path.with_suffix(".json.tmp")

    try:
        with temporary_path.open("w", encoding="utf-8") as file:
            json.dump(record, file, indent=2, ensure_ascii=False)
        os.replace(temporary_path, version_path)
    except OSError as exc:
        if temporary_path.exists():
            temporary_path.unlink()
        raise HTTPException(
            status_code=500,
            detail="Unable to create configuration version"
        ) from exc

    return record


def ensure_initial_version(environment: str) -> list[dict[str, Any]]:
    """Create a baseline version for existing configurations on first history access."""
    records = read_version_records(environment)

    if not records:
        current_config = load_config(environment)
        create_version(
            environment,
            current_config,
            note="Initial configuration"
        )
        records = read_version_records(environment)

    return records


def write_config_atomically(environment: str, config: dict[str, Any]) -> None:
    """Write YAML through a temporary file to avoid partially written configuration."""
    file_path = get_config_path(environment)
    temporary_path = file_path.with_suffix(file_path.suffix + ".tmp")

    try:
        with temporary_path.open("w", encoding="utf-8") as file:
            yaml.safe_dump(
                config,
                file,
                sort_keys=False,
                default_flow_style=False,
                allow_unicode=True
            )
        os.replace(temporary_path, file_path)
    except (OSError, yaml.YAMLError) as exc:
        if temporary_path.exists():
            temporary_path.unlink()
        raise HTTPException(
            status_code=500,
            detail="Unable to save YAML configuration"
        ) from exc


# HOME
@app.get("/")
def home():
    return {
        "message": "DevOps Configuration Management System API is running"
    }


# HEALTH CHECK
@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "application": "DevOps Configuration Manager"
    }


# GET ALL ENVIRONMENTS
@app.get("/api/environments")
def get_environments():
    environments = []

    for env_name in ENVIRONMENTS:
        config = load_config(env_name)
        environment = config.get("environment", {})

        environments.append({
            "name": environment.get("name", env_name.title()),
            "host": environment.get("host", ""),
            "port": environment.get("port", ""),
            "status": environment.get("status", "Unknown")
        })

    return environments


# GET INDIVIDUAL CONFIGURATION
@app.get("/api/configurations/{environment}")
def get_configuration(environment: str):
    return load_config(environment)


# UPDATE AND SAVE CONFIGURATION
@app.put("/api/configurations/{environment}")
def update_configuration(environment: str, config: dict[str, Any]):
    # Confirm the environment exists before processing the request.
    get_config_path(environment)

    errors = validate_config(config)
    if errors:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Configuration validation failed",
                "errors": errors
            }
        )

    # Establish the original file as Version 1 when history is first used.
    records = ensure_initial_version(environment)
    latest_config = records[-1]["config"] if records else None

    # Avoid creating another version if nothing has changed.
    if latest_config == config:
        return {
            "message": "No changes detected. Configuration is already up to date.",
            "environment": environment,
            "status": "unchanged",
            "version": records[-1]["version"]
        }

    # Save the YAML first. Create the version snapshot only after a successful write.
    write_config_atomically(environment, config)
    new_record = create_version(environment, config, note="Configuration updated")

    return {
        "message": "Configuration updated successfully",
        "environment": environment,
        "status": "saved",
        "version": new_record["version"],
        "created_at": new_record["created_at"]
    }


# VALIDATE CONFIGURATION DRAFT OR SAVED FILE
@app.post("/api/configurations/{environment}/validate")
def validate_environment_configuration(
    environment: str,
    config: dict[str, Any] | None = None
):
    # Check environment even when a draft body is supplied.
    get_config_path(environment)

    if config is None:
        config = load_config(environment)

    errors = validate_config(config)

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "environment": environment
    }


# GET CONFIGURATION VERSION HISTORY
@app.get("/api/configurations/{environment}/versions")
def get_configuration_versions(environment: str):
    get_config_path(environment)
    records = ensure_initial_version(environment)

    # Return metadata only; the full configuration is available from the detail endpoint.
    return [
        {
            "version": record["version"],
            "created_at": record["created_at"],
            "note": record.get("note", "Configuration saved")
        }
        for record in reversed(records)
    ]


# GET A PARTICULAR VERSION
@app.get("/api/configurations/{environment}/versions/{version}")
def get_configuration_version(environment: str, version: int):
    get_config_path(environment)

    if version < 1:
        raise HTTPException(status_code=400, detail="Version must be 1 or greater")

    records = read_version_records(environment)
    for record in records:
        if int(record["version"]) == version:
            return record

    raise HTTPException(status_code=404, detail="Configuration version not found")


# ROLLBACK TO A PREVIOUS VERSION
@app.post("/api/configurations/{environment}/rollback/{version}")
def rollback_configuration(environment: str, version: int):
    get_config_path(environment)

    if version < 1:
        raise HTTPException(status_code=400, detail="Version must be 1 or greater")

    records = ensure_initial_version(environment)
    selected_record = next(
        (record for record in records if int(record["version"]) == version),
        None
    )

    if selected_record is None:
        raise HTTPException(status_code=404, detail="Configuration version not found")

    previous_config = selected_record["config"]
    errors = validate_config(previous_config)

    if errors:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Selected version cannot be restored",
                "errors": errors
            }
        )

    # Restore the selected content to the active YAML file.
    write_config_atomically(environment, previous_config)

    # Record rollback as a new version; do not delete or overwrite later versions.
    rollback_record = create_version(
        environment,
        previous_config,
        note=f"Rollback to Version {version}"
    )

    return {
        "message": f"Successfully rolled back to Version {version}",
        "environment": environment,
        "restored_version": version,
        "new_version": rollback_record["version"],
        "created_at": rollback_record["created_at"],
        "status": "rolled_back"
    }
