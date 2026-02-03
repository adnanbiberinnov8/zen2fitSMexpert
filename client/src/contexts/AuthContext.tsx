import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest } from '@/lib/queryClient';

interface User {
  id: string;
  email: string;
  displayName: string;
  role: string;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface TwoFactorPending {
  userId: string;
  email: string;
}

interface LoginResult {
  success: boolean;
  error?: string;
  requires2FA?: boolean;
  userId?: string;
  email?: string;
}

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
  twoFactorPending: TwoFactorPending | null;
  login: (email: string, password: string) => Promise<LoginResult>;
  verify2FA: (code: string) => Promise<{ success: boolean; error?: string }>;
  resend2FA: () => Promise<{ success: boolean; error?: string }>;
  cancel2FA: () => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [twoFactorPending, setTwoFactorPending] = useState<TwoFactorPending | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/user', { credentials: 'include' });
      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const checkAuth = async () => {
      setIsLoading(true);
      await refreshUser();
      setIsLoading(false);
    };
    checkAuth();
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<LoginResult> => {
    try {
      const response = await apiRequest('/api/auth/login', 'POST', { email, password });
      const data = await response.json();

      if (data.success) {
        if (data.requires2FA) {
          // Store pending 2FA state
          setTwoFactorPending({
            userId: data.userId,
            email: data.email
          });
          return {
            success: true,
            requires2FA: true,
            userId: data.userId,
            email: data.email
          };
        } else {
          // Direct login (shouldn't happen with 2FA enabled)
          setUser(data.user);
          return { success: true };
        }
      } else {
        return { success: false, error: data.error || 'Login failed' };
      }
    } catch (error: any) {
      const message = error?.message || 'Login failed';
      return { success: false, error: message };
    }
  };

  const verify2FA = async (code: string): Promise<{ success: boolean; error?: string }> => {
    if (!twoFactorPending) {
      return { success: false, error: 'No pending 2FA verification' };
    }

    try {
      const response = await apiRequest('/api/auth/verify-2fa', 'POST', {
        userId: twoFactorPending.userId,
        code
      });
      const data = await response.json();

      if (data.success) {
        setUser(data.user);
        setTwoFactorPending(null);
        return { success: true };
      } else {
        return { success: false, error: data.error || 'Verification failed' };
      }
    } catch (error: any) {
      const message = error?.message || 'Verification failed';
      return { success: false, error: message };
    }
  };

  const resend2FA = async (): Promise<{ success: boolean; error?: string }> => {
    if (!twoFactorPending) {
      return { success: false, error: 'No pending 2FA verification' };
    }

    try {
      const response = await apiRequest('/api/auth/resend-2fa', 'POST', {
        userId: twoFactorPending.userId
      });
      const data = await response.json();

      if (data.success) {
        return { success: true };
      } else {
        return { success: false, error: data.error || 'Failed to resend code' };
      }
    } catch (error: any) {
      const message = error?.message || 'Failed to resend code';
      return { success: false, error: message };
    }
  };

  const cancel2FA = () => {
    setTwoFactorPending(null);
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', 'POST', {});
    } catch {
    }
    setUser(null);
    setTwoFactorPending(null);
  };

  const isAuthenticated = !!user;

  return (
    <AuthContext.Provider value={{
      isAuthenticated,
      isLoading,
      user,
      twoFactorPending,
      login,
      verify2FA,
      resend2FA,
      cancel2FA,
      logout,
      refreshUser
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
