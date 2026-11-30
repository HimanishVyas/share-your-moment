import { Redirect } from 'expo-router';

/** The centre tab button opens Go Live directly; this route is never shown. */
export default function Create() {
  return <Redirect href="/go-live" />;
}
