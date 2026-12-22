import { QueryClient } from "@tanstack/react-query";

// In a file of its own so that signing out can empty it (stores/auth.ts): most
// of what it holds is one person's, under names that don't say whose.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});
