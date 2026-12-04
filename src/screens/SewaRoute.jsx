import { Suspense, lazy } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';

import { useConfig } from '@sepetakhq/storefront-kit/config/ConfigProvider';

import { sectionText } from '../lib/copy.js';
import { Skeleton } from '../ui/states.jsx';

// Its own chunk: the booking screen is ~800 lines the home page never needs.
const RentalBooking = lazy(() =>
  import('@sepetakhq/storefront-kit/rental/RentalBooking').then((m) => ({ default: m.RentalBooking })),
);

/** /sewa: the kit draws the booking; the page head is ours. A new ?p remounts it. */
export default function SewaRoute() {
  const { brand, tenant } = useConfig();
  const [sp] = useSearchParams();
  const { search } = useLocation();
  const title = sectionText(brand.sections, 'rentals_title');

  return (
    <main aria-label={title}>
      <section className="pc-pagehead" style={{ paddingTop: 40, paddingBottom: 40 }}>
        <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <nav aria-label="Breadcrumb" className="pc-crumbs">
            <Link to="/">Beranda</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{title}</span>
          </nav>
          <h1 style={{ margin: 0, fontSize: 'clamp(32px, 4vw, 44px)', lineHeight: 1.1, fontWeight: 700, overflowWrap: 'anywhere' }}>{title}</h1>
        </div>
      </section>
      <div style={{ padding: '24px var(--pc-gutter) 0' }}>
        <Suspense fallback={<Skeleton height={360} radius={16} style={{ maxWidth: 560, margin: '0 auto' }} />}>
          <RentalBooking key={search} shop={tenant.slug} product={sp.get('p')} outlet={sp.get('o')} />
        </Suspense>
      </div>
    </main>
  );
}
