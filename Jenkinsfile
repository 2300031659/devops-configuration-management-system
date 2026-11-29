
pipeline {
    agent any

    stages {
        stage('Checkout') {
            steps {
                echo 'Checking out project source code'
                checkout scm
            }
        }

        stage('Build Backend Docker Image') {
            steps {
                echo 'Building backend image'
                sh 'docker build -t devops-backend:latest ./backend'
            }
        }

        stage('Build Frontend Docker Image') {
            steps {
                echo 'Building frontend image'
                sh 'docker build -t devops-frontend:latest ./frontend'
            }
        }

        stage('Verify Docker Images') {
            steps {
                sh 'docker images'
                echo 'Both Docker images built successfully!'
            }
        }
    }

    post {
        success {
            echo 'CI Pipeline completed successfully!'
        }
        failure {
            echo 'CI Pipeline failed. Check the console output.'
        }
    }
}
