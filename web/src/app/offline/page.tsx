import { SavedPages } from "./SavedPages";

export const dynamic = "force-static";

/** Shown with no signal when the page asked for was never saved on this phone. Needs no sign-in and no server. */
export default function Offline() {
  return (
    <main className="mx-auto max-w-xl px-5 py-12">
      <h1 className="text-xl font-semibold">No signal</h1>
      <p className="text-lg font-semibold" lang="ar" dir="rtl">لا توجد إشارة</p>
      <p className="mt-2 text-sm text-muted">This page is not saved on this phone. The pages below are, and inspections you sign on them are sent when signal returns.</p>
      <p className="mt-1 text-sm text-muted" lang="ar" dir="rtl">هذه الصفحة غير محفوظة على الهاتف. الصفحات أدناه محفوظة، والفحوص التي توقعها فيها تُرسل عند عودة الإشارة.</p>
      <SavedPages />
    </main>
  );
}
