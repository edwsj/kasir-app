import { Page } from '@/components/layout/Page';
import { EmptyState } from '@/components/ui';
import type { MoreSection } from './sections';

export function PlaceholderPage({ section }: { section: MoreSection }) {
  return (
    <Page title={section.title} backTo="/lainnya">
      <EmptyState
        icon={section.icon}
        title="Belum tersedia"
        description="Bagian ini dikerjakan di fase berikutnya."
      />
    </Page>
  );
}
