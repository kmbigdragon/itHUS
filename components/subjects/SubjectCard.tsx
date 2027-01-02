import Link from "next/link";
import { CompletedBadge } from "@/components/CompletedBadge";
import type { TreeNode } from "@/utils/tree";
import {
  describeCount,
  getSubjectCode,
  getSubjectSymbol,
  getSubjectTitle,
  isCompletedSubject,
} from "@/utils/subjects";

export function SubjectCard({ subject }: { subject: TreeNode }) {
  const code = getSubjectCode(subject.name);
  const completed = isCompletedSubject(subject.name);

  return (
    <Link
      href={`/subjects/${subject.path}`}
      className="group relative isolate flex h-full flex-col overflow-hidden rounded-xl border border-primary/30 bg-surface p-3.5 in-data-see-through:bg-surface/80 dark:in-data-see-through:bg-surface/92 shadow-[0_2px_8px_-3px_rgb(0_60_67/0.3)] transition duration-200 hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_6px_24px_-8px_var(--color-accent)] motion-reduce:transform-none sm:p-5 dark:border-primary/10 dark:shadow-none dark:hover:border-accent dark:hover:shadow-[0_6px_24px_-8px_var(--color-accent)]"
    >
      <span
        aria-hidden
        className="absolute right-2.5 bottom-1 -z-10 font-mono text-xl font-bold whitespace-nowrap text-accent/45 transition-colors duration-200 select-none group-hover:text-accent/80 dark:text-accent/20 dark:group-hover:text-accent/50 sm:right-4 sm:bottom-1 sm:text-5xl"
      >
        {getSubjectSymbol(subject.name)}
      </span>

      <div className="mb-1.5 flex items-center justify-between gap-2 sm:mb-2 sm:gap-3">
        <span className="font-mono text-xs font-semibold text-secondary">
          {code}
        </span>
        {completed && (
          <>
            <CompletedBadge className="sm:hidden" />
            <span className="hidden sm:block">
              <CompletedBadge variant="label" />
            </span>
          </>
        )}
      </div>

      <h3 className="text-[0.9375rem] font-semibold leading-snug text-primary sm:text-lg">
        {getSubjectTitle(subject.name)}
      </h3>

      <p className="mt-auto pt-2 text-xs text-primary/75 dark:text-primary/60 sm:pt-3 sm:text-sm">
        {describeCount(subject.lessons, subject.pdfs)}
      </p>
    </Link>
  );
}

/** Môn chưa có bài: hiện mờ, không bấm được để tránh vào trang trống */
export function EmptySubjectItem({ subject }: { subject: TreeNode }) {
  return (
    <li className="flex items-baseline gap-3 rounded-lg border border-dashed border-primary/35 bg-[color-mix(in_srgb,var(--scene)_88%,transparent)] px-4 py-3 text-sm dark:border-primary/15">
      <span className="font-mono text-xs text-primary/70 dark:text-primary/50">
        {getSubjectCode(subject.name)}
      </span>
      <span className="text-primary/75 dark:text-primary/60">{getSubjectTitle(subject.name)}</span>
    </li>
  );
}
