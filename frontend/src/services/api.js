
import axios from 'axios'

const API = axios.create({
  baseURL: '/',
  headers: {
    'Content-Type': 'application/json'
  }
})

export const getHealth = async () => {
  const response = await API.get('/api/health')
  return response.data
}

export const getEnvironments = async () => {
  const response = await API.get('/api/environments')
  return response.data
}

export default API
