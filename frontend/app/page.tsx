import { redirect } from 'next/navigation';

// The dashboard is the home page: "/" just forwards to it.
export default function Home() {
  redirect('/cognipath');
}
