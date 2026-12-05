import { createContext, useContext } from 'react';
export const PermissionContext = createContext(null);
export const userCan = (user, permission) => user?.role !== 'provider' && (!user?.permissions || user.permissions.includes(permission));
export const usePermissions = () => { const user = useContext(PermissionContext); return (permission) => userCan(user, permission); };
