import { redirect } from 'next/navigation';

/** Topics are part of Explore now; old links land there. */
export default function TopicsPage() {
  redirect('/explore#topics');
}
