import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Compass,
  ExternalLink,
  Filter,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingCards,
  Modal,
  ScholarshipCard,
  SearchBar,
  Select,
  useToast,
} from '../components/ui';
import { api, formatCurrency, formatShortDate } from '../lib/api';
import type { Scholarship } from '../types';

export function DiscoveryPage() {
  const [searchParams] = useSearchParams();
  const initialSort = searchParams.get('sort') || 'match';

  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [knownById, setKnownById] = useState<Record<string, Scholarship>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [degree, setDegree] = useState('All');
  const [eligibility, setEligibility] = useState('All');
  const [schemeCategory, setSchemeCategory] = useState('All');
  const [stateScope, setStateScope] = useState('All');
  const [sort, setSort] = useState(initialSort);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const { notify } = useToast();

  const fetchList = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.getScholarships({
        q: search,
        degree,
        eligibility,
        scheme_category: schemeCategory,
        state_scope: stateScope,
        sort,
        verified: verifiedOnly,
        saved: savedOnly,
      });
      setScholarships(res.items);
      setKnownById((prev) => {
        const next = { ...prev };
        for (const item of res.items) next[item.id] = item;
        return next;
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load scholarships';
      setLoadError(msg);
      notify(msg, 'info');
    } finally {
      setLoading(false);
    }
  }, [search, degree, eligibility, schemeCategory, stateScope, sort, verifiedOnly, savedOnly, notify]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchList();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchList]);

  const handleToggleSave = async (id: string) => {
    try {
      const res = await api.toggleSaveScholarship(id);
      setScholarships((prev) => prev.map((s) => (s.id === id ? { ...s, saved: res.saved } : s)));
      notify(res.saved ? 'Saved to shortlist.' : 'Removed from shortlist.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to save scheme', 'info');
    }
  };

  const handleTrackApp = async (id: string) => {
    try {
      await api.createApplication(id);
      setScholarships((prev) =>
        prev.map((s) => (s.id === id ? { ...s, application_status: 'Drafting' } : s))
      );
      notify('Checklist initialized for manual portal submission.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to prepare checklist', 'info');
    }
  };

  const handleToggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        notify('Select up to 3 Indian schemes for side-by-side comparison.', 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const comparedItems = useMemo(
    () => compareIds.map((id) => knownById[id]).filter((s): s is Scholarship => Boolean(s)),
    [compareIds, knownById]
  );

  const resetFilters = () => {
    setSearch('');
    setDegree('All');
    setEligibility('All');
    setSchemeCategory('All');
    setStateScope('All');
    setSort('match');
    setVerifiedOnly(false);
    setSavedOnly(false);
  };

  return (
    <AppShell
      title="India Scholarship Discovery"
      subtitle="Explore Central Govt (NSP, AICTE, UGC), State Govt, CSR, NGO, and Trust schemes in INR (₹)"
      actions={
        compareIds.length > 0 ? (
          <Button
            variant="deep"
            size="sm"
            onClick={() => setCompareOpen(true)}
            icon={<Scale className="w-3.5 h-3.5" />}
          >
            Compare Selected ({compareIds.length})
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <Card padding="md" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search NSP, AICTE, Tamil Nadu, B.E., CSR..."
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 lg:col-span-8 gap-2.5">
              <Select
                label="Degree"
                value={degree}
                onChange={(e) => setDegree(e.target.value)}
                options={[
                  { label: 'All Degrees', value: 'All' },
                  { label: 'UG', value: 'UG' },
                  { label: 'PG', value: 'PG' },
                  { label: 'Diploma', value: 'Diploma' },
                  { label: 'ITI', value: 'ITI' },
                ]}
              />
              <Select
                label="Source Type"
                value={schemeCategory}
                onChange={(e) => setSchemeCategory(e.target.value)}
                options={[
                  { label: 'All Sources', value: 'All' },
                  { label: 'Government of India', value: 'Government of India' },
                  { label: 'State Government', value: 'State Government' },
                  { label: 'Private & CSR', value: 'Private & CSR' },
                  { label: 'NGO & Trust', value: 'NGO & Trust' },
                  { label: 'Corporate & Foundation', value: 'Corporate & Foundation' },
                ]}
              />
              <Select
                label="State Scope"
                value={stateScope}
                onChange={(e) => setStateScope(e.target.value)}
                options={[
                  { label: 'All India & States', value: 'All' },
                  { label: 'All India', value: 'All India' },
                  { label: 'Tamil Nadu', value: 'Tamil Nadu' },
                  { label: 'North Eastern States', value: 'North Eastern States' },
                ]}
              />
              <Select
                label="Eligibility"
                value={eligibility}
                onChange={(e) => setEligibility(e.target.value)}
                options={[
                  { label: 'All Decisions', value: 'All' },
                  { label: 'Eligible', value: 'Eligible' },
                  { label: 'Potentially eligible', value: 'Potentially eligible' },
                  { label: 'More information required', value: 'More information required' },
                  { label: 'Not eligible', value: 'Not eligible' },
                  { label: 'Not verified', value: 'Not verified' },
                  { label: 'Expired', value: 'Expired' },
                ]}
              />
              <Select
                label="Sort By"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                options={[
                  { label: 'Best Eligibility', value: 'match' },
                  { label: 'Highest Award (₹)', value: 'award' },
                  { label: 'Nearest Deadline', value: 'deadline' },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#6A7E3F]/14">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setVerifiedOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-dm font-medium border transition cursor-pointer ${
                  verifiedOnly
                    ? 'bg-[#6A7E3F] text-[#FBF6F6] border-[#6A7E3F]'
                    : 'bg-[#FBF6F6] text-[#4C5C2D] border-[#6A7E3F]/25 hover:border-[#6A7E3F]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Official Verified Only
              </button>

              <button
                type="button"
                onClick={() => setSavedOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-dm font-medium border transition cursor-pointer ${
                  savedOnly
                    ? 'bg-[#6A7E3F] text-[#FBF6F6] border-[#6A7E3F]'
                    : 'bg-[#FBF6F6] text-[#4C5C2D] border-[#6A7E3F]/25 hover:border-[#6A7E3F]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                Saved Shortlist
              </button>

              {(search ||
                degree !== 'All' ||
                eligibility !== 'All' ||
                schemeCategory !== 'All' ||
                stateScope !== 'All' ||
                verifiedOnly ||
                savedOnly) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-dm font-medium text-[#4C5C2D]/75 hover:text-[#4C5C2D] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Reset filters
                </button>
              )}
            </div>

            <p className="text-xs font-dm text-[#4C5C2D]/72 tabular-nums">
              Showing <span className="font-semibold text-[#4C5C2D]">{scholarships.length}</span>{' '}
              Indian schemes · Select up to 3 to compare
            </p>
          </div>
        </Card>

        {loading ? (
          <LoadingCards count={6} />
        ) : loadError ? (
          <ErrorState
            title="Unable to load Indian scholarships"
            message={loadError}
            onRetry={fetchList}
          />
        ) : scholarships.length === 0 ? (
          <EmptyState
            icon={<Filter className="w-5 h-5" />}
            title="No Indian scholarships match those filters"
            description="Adjust your degree, state scope, source type, or eligibility filters."
            action={
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear all filters
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {scholarships.map((sch) => (
              <ScholarshipCard
                key={sch.id}
                scholarship={sch}
                onToggleSave={handleToggleSave}
                onTrackApplication={handleTrackApp}
                showCompare
                compareSelected={compareIds.includes(sch.id)}
                onToggleCompare={handleToggleCompare}
              />
            ))}
          </div>
        )}
      </div>

      {compareIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl">
          <div className="rounded-xl bg-[#4C5C2D] text-[#FBF6F6] px-4 py-3 shadow-[0_16px_40px_-8px_rgba(76,92,45,0.45)] border border-[#6A7E3F] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-dm">
              <Scale className="w-4 h-4 shrink-0" />
              <span>
                <strong>{compareIds.length}</strong>/3 schemes selected for comparison
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-xs font-dm text-[#FBF6F6]/78 hover:text-[#FBF6F6] px-2 py-1 cursor-pointer"
              >
                Clear
              </button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCompareOpen(true)}
                className="border border-[#FBF6F6]/25"
              >
                Compare Now
              </Button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Side-by-Side Indian Scheme Comparison"
        subtitle="Compare official portals, INR awards, eligibility status, renewal rules, and certificates"
        maxWidth="max-w-4xl"
      >
        {comparedItems.length === 0 ? (
          <EmptyState
            icon={<Compass className="w-5 h-5" />}
            title="No schemes selected"
            description="Select up to 3 schemes using the compare button on any discovery card."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-dm text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#6A7E3F]/22">
                  <th className="py-3 pr-4 text-xs font-semibold uppercase tracking-wider text-[#4C5C2D]/65 w-40">
                    Criteria
                  </th>
                  {comparedItems.map((item) => (
                    <th key={item.id} className="py-3 px-3 min-w-[210px]">
                      <span className="font-montserrat font-semibold text-sm text-[#4C5C2D] block">
                        {item.name}
                      </span>
                      <span className="text-xs font-normal text-[#4C5C2D]/70">
                        {item.scheme_category} · {item.state_scope}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6A7E3F]/14">
                <tr>
                  <td className="py-3 pr-4 font-semibold text-[#4C5C2D]/75">Decision</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="py-3 px-3 font-bold text-[#6A7E3F] tabular-nums">
                      {item.eligibility_status} ({item.match_percentage}%)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-[#4C5C2D]/75">Award (INR)</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="py-3 px-3 font-semibold text-[#4C5C2D] tabular-nums">
                      {formatCurrency(item.award_amount)} · {item.award_display}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-[#4C5C2D]/75">Official Portal</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="py-3 px-3">
                      {item.verified_source && item.official_url ? (
                        <a
                          href={item.official_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#6A7E3F] font-medium hover:underline"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {item.portal_name}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#4C5C2D]">
                          <AlertTriangle className="w-3.5 h-3.5" /> Unverified source
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-[#4C5C2D]/75">Deadline</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="py-3 px-3 text-[#4C5C2D] tabular-nums">
                      {formatShortDate(item.deadline)} (
                      {item.days_until_deadline >= 0 ? `${item.days_until_deadline}d left` : 'Closed'})
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-[#4C5C2D]/75">Required Docs</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {item.required_docs.map((doc) => (
                          <Badge key={doc} tone="subtle">
                            {doc}
                          </Badge>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-[#4C5C2D]/75">Action</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="py-3 px-3">
                      <Link to={`/eligibility/${item.id}`} onClick={() => setCompareOpen(false)}>
                        <Button variant="primary" size="sm">
                          Inspect Rules
                        </Button>
                      </Link>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
