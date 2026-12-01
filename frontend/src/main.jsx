import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import App from './App';
import { ThemeProvider } from '@/context/ThemeContext';
import { AuthProvider } from '@/context/AuthContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ServerWakeBanner } from '@/components/common/ServerWakeBanner';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Don't retry client errors (403/404 etc.); retry network/server errors twice.
      retry: (count, error) => {
        const status = error?.response?.status;
        if (status && status < 500) return false;
        return count < 2;
      },
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <TooltipProvider>
              <App />
              <ServerWakeBanner />
              <Toaster
                position="bottom-right"
                gutter={10}
                toastOptions={{
                  duration: 3500,
                  className:
                    '!rounded-xl !border !border-border !bg-popover !px-4 !py-3 !text-sm !text-popover-foreground !shadow-lift',
                  success: { iconTheme: { primary: 'hsl(154 62% 38%)', secondary: '#fff' } },
                  error: { duration: 5000, iconTheme: { primary: 'hsl(356 72% 51%)', secondary: '#fff' } },
                }}
              />
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
