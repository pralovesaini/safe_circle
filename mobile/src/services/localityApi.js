import apiClient from './api';

export const localityApi = {
  getAllLocalities: () => apiClient.get('/localities'),
  searchLocalities: (q) => apiClient.get('/localities/search', { params: { q } }),
  resolveLocality: (payload) => apiClient.post('/localities/resolve', payload),
  getLocalityById: (id) => apiClient.get(`/localities/${id}`)
};

export default localityApi;

