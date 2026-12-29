import { Link } from 'react-router';
import PageHeader from '@/components/PageHeader';

export default function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" />
      <p>
        There is nothing at this address.{' '}
        <Link to="/downloads" className="text-primary underline">Go to Downloads</Link>
      </p>
    </>
  );
}
