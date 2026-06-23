import Axios from 'axios';

const axios = Axios.create();

// Existing calls retain their readable API paths while production requests use
// the same host that served the UI. Vite proxies these paths during development.
axios.interceptors.request.use((config) => {
  if (config.url?.startsWith('http://localhost:8000/api')) {
    config.url = config.url.replace('http://localhost:8000', '');
  }
  return config;
});

export default axios;
