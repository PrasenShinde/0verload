import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <Tooltip content={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
      <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle dark mode">
        <Sun className={isDark ? 'hidden' : 'block'} />
        <Moon className={isDark ? 'block' : 'hidden'} />
      </Button>
    </Tooltip>
  );
}
