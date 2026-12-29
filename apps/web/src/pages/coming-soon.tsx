import { Page, Empty } from '@/components/page';

export function ComingSoon({ title, slice }: { title: string; slice: string }) {
  return (
    <Page title={title}>
      <Empty title={`${title} arrives in ${slice}.`} hint="This screen is part of the build plan (doc 06 §13)." />
    </Page>
  );
}
