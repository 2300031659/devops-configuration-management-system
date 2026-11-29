
import API from './api'

// Get configuration for an environment
export const getConfiguration = async (environment) => {
  const response = await API.get(
    `/api/configurations/${environment}`
  )
  return response.data
}

// Update and save configuration
export const updateConfiguration = async (environment, config) => {
  const response = await API.put(
    `/api/configurations/${environment}`,
    config
  )
  return response.data
}

// Validate configuration
export const validateConfiguration = async (environment, config) => {
  const response = await API.post(
    `/api/configurations/${environment}/validate`,
    config
  )
  return response.data
}

// Get all saved versions
export const getConfigurationVersions = async (environment) => {
  const response = await API.get(
    `/api/configurations/${environment}/versions`
  )
  return response.data
}

// Get details of one version
export const getConfigurationVersion = async (environment, version) => {
  const response = await API.get(
    `/api/configurations/${environment}/versions/${version}`
  )
  return response.data
}

// Rollback to an older version
export const rollbackConfiguration = async (environment, version) => {
  const response = await API.post(
    `/api/configurations/${environment}/rollback/${version}`
  )
  return response.data
}
