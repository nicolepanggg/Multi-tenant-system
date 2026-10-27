import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getCurrentUser, login, logout } from '../api/auth'
import { ApiError } from '../api/client'

export const authQueryKey = ['auth', 'currentUser'] as const
export const useCurrentUser = () => useQuery({
  queryKey: authQueryKey,
  queryFn: getCurrentUser,
  retry: (failureCount, error) => error instanceof ApiError && ![400, 401, 403].includes(error.status ?? 0) && failureCount < 2,
})
export const useLogin = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userCode, password }: { userCode: string; password: string }) => login(userCode, password),
    onSuccess: (user) => queryClient.setQueryData(authQueryKey, user),
  })
}
export const useLogout = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: logout,
    onSettled: () => queryClient.removeQueries({ queryKey: ['auth'] }),
  })
}

