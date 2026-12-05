import { useSelector, useDispatch } from 'react-redux';
import { loginSuccess, logoutUser, updateUserLocality } from '../redux/slices/authSlice';

export const useAuth = () => {
  const dispatch = useDispatch();
  const { user, token, isAuthenticated, isLoading, error } = useSelector((state) => state.auth);

  return {
    user,
    token,
    isAuthenticated,
    isLoading,
    error,
    login: (userData) => dispatch(loginSuccess(userData)),
    logout: () => dispatch(logoutUser()),
    setLocality: (locality) => dispatch(updateUserLocality(locality))
  };
};

export default useAuth;

