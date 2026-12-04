export default defineNuxtRouteMiddleware(() => {
  const { isAuthenticated } = useOperatorAuth();

  if (!isAuthenticated.value) {
    return navigateTo('/login');
  }
});
