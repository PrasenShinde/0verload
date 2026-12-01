import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/common/Brand';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <LogoMark className="size-12" />
      <div>
        <h1 className="text-3xl font-bold">This page doesn’t exist</h1>
        <p className="mt-2 text-muted-foreground">The link may be broken, or the project may have been deleted.</p>
      </div>
      <Button asChild>
        <Link to="/">Go to my dashboard</Link>
      </Button>
    </div>
  );
}
