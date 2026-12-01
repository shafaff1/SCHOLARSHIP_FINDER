import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { EligibilityStatus, Scholarship } from '../../types';
import { formatShortDate } from '../../lib/api';
import { Badge, type BadgeTone } from './Badge';
import { Button } from './Button';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';

export function eligibilityTone(status: EligibilityStatus): BadgeTone {
  switch (status) {
    case 'Eligible':
      return 'primary';
    case 'Potentially eligible':
      return 'subtle';
    case 'More information required':
      return 'dashed';
    case 'Not eligible':
      return 'deep';
    case 'Expired':
      return 'outline';
    case 'Not verified':
      return 'solid';
  }
}

export function ScholarshipCard({
  scholarship,
  onToggleSave,
  onTrackApplication,
  compareSelected = false,
  onToggleCompare,
  showCompare = false,
}: {
  scholarship: Scholarship;
  onToggleSave?: (id: string) => void;
  onTrackApplication?: (id: string) => void;
  compareSelected?: boolean;
  onToggleCompare?: (id: string) => void;
  showCompare?: boolean;
}) {
  return (
    <Card interactive padding="md" className="flex flex-col justify-between gap-4 h-full">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={eligibilityTone(scholarship.eligibility_status)}>
                {scholarship.eligibility_status}
              </Badge>
              {scholarship.verified_source ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-dm font-medium text-[#6A7E3F]">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  Official Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-dm font-semibold text-[#4C5C2D]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Unverified Source
                </span>
              )}
            </div>
            <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D] leading-snug pt-0.5">
              {scholarship.name}
            </h3>
            <p className="text-xs font-dm text-[#4C5C2D]/74">
              {scholarship.provider} · {scholarship.scheme_category} ({scholarship.state_scope})
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {showCompare && onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(scholarship.id)}
                title={compareSelected ? 'Remove from comparison' : 'Compare scholarship'}
                aria-label={compareSelected ? 'Remove from comparison' : 'Compare scholarship'}
                aria-pressed={compareSelected}
                className={`p-2 rounded-lg border text-xs transition cursor-pointer ${
                  compareSelected
                    ? 'bg-[#4C5C2D] text-[#FBF6F6] border-[#4C5C2D]'
                    : 'bg-[#FBF6F6] text-[#4C5C2D]/75 border-[#6A7E3F]/25 hover:border-[#6A7E3F] hover:text-[#4C5C2D]'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(scholarship.id)}
                title={scholarship.saved ? 'Saved in shortlist' : 'Save scholarship'}
                aria-label={scholarship.saved ? 'Remove bookmark' : 'Save scholarship'}
                aria-pressed={scholarship.saved}
                className={`p-2 rounded-lg border transition cursor-pointer ${
                  scholarship.saved
                    ? 'bg-[#6A7E3F]/14 text-[#4C5C2D] border-[#6A7E3F]'
                    : 'bg-[#FBF6F6] text-[#4C5C2D]/70 border-[#6A7E3F]/25 hover:border-[#6A7E3F] hover:text-[#4C5C2D]'
                }`}
              >
                <Bookmark
                  className="w-3.5 h-3.5"
                  fill={scholarship.saved ? '#6A7E3F' : 'none'}
                />
              </button>
            )}
          </div>
        </div>

        <p className="text-xs sm:text-[13px] font-dm text-[#4C5C2D]/78 line-clamp-2 leading-relaxed">
          {scholarship.description}
        </p>

        <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#6A7E3F]/[0.05] border border-[#6A7E3F]/16 p-3">
          <div>
            <span className="block text-[11px] font-dm text-[#4C5C2D]/65">Scholarship Award</span>
            <span className="block text-sm font-dm font-bold text-[#4C5C2D] tabular-nums mt-0.5 truncate">
              {scholarship.award_display}
            </span>
            <span className="block text-[10px] font-dm text-[#4C5C2D]/65 truncate mt-0.5">
              {scholarship.portal_name}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-dm text-[#4C5C2D]/65">Deadline</span>
            <span className="inline-flex items-center gap-1 text-xs font-dm font-semibold text-[#4C5C2D] mt-0.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[#6A7E3F] shrink-0" />
              {formatShortDate(scholarship.deadline)}
            </span>
            <span className="block text-[11px] font-dm text-[#6A7E3F] font-medium">
              {scholarship.days_until_deadline >= 0
                ? `${scholarship.days_until_deadline} days remaining`
                : 'Closed / Expired'}
            </span>
          </div>
        </div>

        <ProgressBar
          value={scholarship.match_percentage}
          label="Indian Eligibility Match"
          height="h-1.5"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#6A7E3F]/14">
        <Link to={`/eligibility/${scholarship.id}`} className="flex-1 min-w-[130px]">
          <Button variant="secondary" size="sm" className="w-full">
            Check Eligibility
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Button>
        </Link>

        {scholarship.application_status ? (
          <Link to="/applications" className="flex-1 min-w-[130px]">
            <Button variant="ghost" size="sm" className="w-full border border-[#6A7E3F]/22">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#6A7E3F]" />
              Tracked
            </Button>
          </Link>
        ) : (
          onTrackApplication && (
            <Button
              variant="primary"
              size="sm"
              className="flex-1 min-w-[130px]"
              disabled={scholarship.days_until_deadline < 0 || !scholarship.verified_source}
              onClick={() => onTrackApplication(scholarship.id)}
            >
              {scholarship.days_until_deadline < 0
                ? 'Cycle Closed'
                : !scholarship.verified_source
                  ? 'Verify First'
                  : 'Prepare Checklist'}
            </Button>
          )
        )}
      </div>
    </Card>
  );
}
