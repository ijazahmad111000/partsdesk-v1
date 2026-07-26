export function useAuthUser() {
  try {
    return JSON.parse(localStorage.getItem('pos_user') || 'null');
  } catch {
    return null;
  }
}

export function hasRole(user, ...roles) {
  return !!user && roles.includes(user.role);
}
