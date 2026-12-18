'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, Info } from 'lucide-react';
import { submitVendorProfileAction } from '@/app/(app)/vendor/actions';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { parseVendorProfile, type VendorPhoto, type VendorProfile } from '@/lib/vendorProfile';
import { BusinessFields, type SelectedListing } from './BusinessFields';
import { fillVendorDraft, type ListingMatch } from '@/lib/vendorAutofill';
import { SectionCard as FormSection } from './fields';
import { websiteWithProtocol } from '@/lib/marketOnboarding';
import { AboutFields, LinkFields, type DetailForm } from './ProfileDetails';
import { Field, FieldErrorsContext, TextInput } from './fields';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { StickyBar, focusFirstInvalid, toErrorMap, type Notice } from './StickyBar';
import { VendorLocation, type LocationDraft } from './VendorLocation';
import { VendorPhotos } from './VendorPhotos';

type Product = (typeof PRODUCT_CODES)[number];

/** The form as typed: every optional text is a string, rows may be blank. */
interface ProfileForm extends DetailForm {
  name: string;
  products: Product[];
  phone: string;
  email: string;
  photos: VendorPhoto[];
  location?: LocationDraft;
}

function toForm(profile: VendorProfile): ProfileForm {
  return {
    name: profile.name ?? '',
    location: profile.location,
    products: [...profile.products],
    items: [...profile.items],
    description: profile.description ?? '',
    website: profile.website ?? '',
    social_profiles: profile.social_profiles.map((row) => ({ platform: row.platform, url: row.url })),
    phone: profile.phone ?? '',
    email: profile.email ?? '',
    photos: profile.photos.map((photo) => ({ ...photo })),
  };
}

/** Blank rows dropped and text trimmed, so an empty row never blocks sending. */
function compact(form: ProfileForm): ProfileForm {
  return {
    ...form,
    name: form.name.trim(),
    items: form.items.map((item) => item.trim()).filter(Boolean),
    description: form.description.trim(),
    website: websiteWithProtocol(form.website),
    social_profiles: form.social_profiles.map((row) => ({ ...row, url: row.url.trim() })).filter((row) => row.url),
    phone: form.phone.trim(),
    email: form.email.trim(),
    photos: form.photos.map((photo) => ({ ...photo, alt: photo.alt?.trim() || undefined })),
  };
}

function fingerprint(form: ProfileForm): string {
  return JSON.stringify(compact(form));
}

function autofill(form: ProfileForm, match: ListingMatch, useName: boolean): ProfileForm {
  const filled = fillVendorDraft({ ...form, location: undefined }, match.profile);
  return {
    ...form,
    name: useName ? match.profile.name : filled.name,
    products: filled.products,
    items: filled.items,
    website: filled.website ?? '',
    description: filled.description ?? '',
    social_profiles: filled.social_profiles,
  };
}

export interface ProfileEditorProps {
  match: ListingMatch | null;
  existing: SelectedListing | null;
  linked: boolean;
  initial: VendorProfile;
  /** Something is already live, so a send is a change, not a first review. */
  hasLive: boolean;
  /** A draft nobody has sent yet may go as it is. */
  canSendUnchanged: boolean;
  limits: { maxPhotos: number; maxPhotoBytes: number; photoTypes: string[] };
}

export function ProfileEditor({ initial, match, existing, linked, hasLive, canSendUnchanged, limits }: ProfileEditorProps) {
  const router = useRouter();
  const formRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<ProfileForm>(() => match ? autofill(toForm(initial), match, false) : toForm(initial));
  const [listing, setListing] = useState<SelectedListing | undefined>(() =>
    match ? { slug: match.slug, name: match.profile.name, place: match.place, center: match.center, zip: match.zip } : existing ?? undefined);
  const before = useRef(match ? { original: toForm(initial), filled: form } : null);
  const [baseline, setBaseline] = useState(() => fingerprint(toForm(initial)));
  const [sentOnce, setSentOnce] = useState(false);
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, startSending] = useTransition();

  const dirty = fingerprint(form) !== baseline || listing?.slug !== existing?.slug;

  function pick(item: ListingMatch) {
    const filled = autofill(form, item, true);
    before.current = { original: form, filled };
    setListing({ slug: item.slug, name: item.profile.name, place: item.place, center: item.center, zip: item.zip });
    setForm(filled);
    setNotice(null);
  }

  function removeMatch() {
    const snapshot = before.current;
    if (snapshot) {
      // Undo only fields we filled, preserving subsequent edits and uploads.
      const restored = { ...form };
      for (const key of ['name', 'products', 'items', 'description', 'website', 'social_profiles'] as const) {
        if (JSON.stringify(form[key]) === JSON.stringify(snapshot.filled[key])) Object.assign(restored, { [key]: snapshot.original[key] });
      }
      setForm(restored);
    }
    before.current = null;
    setListing(undefined);
    setNotice(null);
  }

  // Errors from the last send fade out as they are fixed; new ones wait for the next send.
  const errors = useMemo(() => {
    const paths = Object.keys(submitted);
    if (paths.length === 0) return submitted;
    const check = parseVendorProfile(compact(form));
    // Photo errors come from the server only (an upload it does not recognise), so they stay until the photos change.
    const current: Record<string, string> = check.ok ? {} : toErrorMap(check.errors);
    return Object.fromEntries(
      paths.filter((path) => path in current || /^photos\.\d+$/.test(path)).map((path) => [path, current[path] ?? submitted[path]]),
    );
  }, [submitted, form]);

  function update<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }

  function showErrors(list: { path: string; message: string }[], text: string) {
    setSubmitted(toErrorMap(list));
    setNotice({ tone: 'error', text });
    focusFirstInvalid(formRef.current);
  }

  function submit() {
    if (sending || uploading) return;
    const payload = compact(form);
    setForm(payload);
    const parsed = parseVendorProfile(payload);
    if (!parsed.ok) {
      showErrors(parsed.errors, 'A few fields need a fix before you send this.');
      return;
    }
    setSubmitted({});
    setNotice(null);
    startSending(async () => {
      try {
        const result = await submitVendorProfileAction(payload, linked ? null : listing?.slug ?? null);
        if (result.ok) {
          setBaseline(fingerprint(payload));
          setSentOnce(true);
          setNotice({ tone: 'success', text: result.message ?? 'Sent for review.' });
          before.current = null;
          if (match) router.replace('/vendor/profile');
          router.refresh();
        } else if (result.fieldErrors?.length) {
          showErrors(result.fieldErrors, result.error);
        } else {
          setNotice({ tone: 'error', text: result.error });
        }
      } catch {
        setNotice({ tone: 'error', text: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  const canSend = dirty || (canSendUnchanged && !sentOnce);

  return (
    <FieldErrorsContext.Provider value={errors}>
      {/* Not a <form>: Enter in a field should never send the whole profile. */}
      <div ref={formRef} className="flex flex-col gap-4">
        <LeaveGuard when={dirty || uploading} />
        <FormSection title="Business">
          <BusinessFields
            listing={listing}
            requested={!!existing && !linked && listing?.slug === existing.slug}
            onPick={pick}
            onUndo={linked ? undefined : removeMatch}
            name={form.name}
            products={form.products}
            onName={(value) => update('name', value)}
            onProducts={(value) => update('products', value)}
          />
          <AboutFields form={form} update={update<keyof DetailForm>} />
        </FormSection>

        <VendorLocation value={form.location} hint={listing} onChange={(value) => update('location', value)} />

        <FormSection id="photos" title="Photos" description="Up to 7 photos. Use the arrows to choose the cover.">
          <VendorPhotos
            photos={form.photos}
            onChange={(change) => {
              setForm((current) => ({ ...current, photos: change(current.photos) }));
              // A server complaint about photo N no longer points at the same photo.
              setSubmitted((current) => Object.fromEntries(Object.entries(current).filter(([path]) => !/^photos\.\d+$/.test(path))));
              setNotice(null);
            }}
            onUploadingChange={setUploading}
            maxPhotos={limits.maxPhotos}
            maxBytes={limits.maxPhotoBytes}
            contentTypes={limits.photoTypes}
          />
        </FormSection>

        <FormSection id="contact" title="Links and contact">
          <LinkFields form={form} update={update<keyof DetailForm>} />

          <p className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
            <span>
              The phone and email below are <span className="font-medium">shown on your public page</span>. Leave them blank if you would rather not.
              The email you sign in with is never shown.
            </span>
          </p>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Public phone" optional path="phone">
              {(control) => (
                <TextInput
                  {...control}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={form.phone}
                  maxLength={40}
                  placeholder="(555) 123 4567"
                  onChange={(event) => update('phone', event.target.value)}
                />
              )}
            </Field>
            <Field label="Public email" optional path="email">
              {(control) => (
                <TextInput
                  {...control}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={form.email}
                  maxLength={254}
                  placeholder="hello@greengatefarm.com"
                  onChange={(event) => update('email', event.target.value)}
                />
              )}
            </Field>
          </div>
        </FormSection>

        <p className="flex items-start gap-2 px-1 text-sm text-zinc-600 dark:text-zinc-400">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
          {hasLive
            ? 'Your live page stays as it is until we approve the changes.'
            : 'We check every new profile, usually within two business days, and email you when it is live.'}
        </p>

        <StickyBar
          notice={notice}
          idle={uploading ? 'Waiting for photos to finish uploading.' : 'We review changes before publishing.'}
          label="Send for review"
          busyLabel="Sending"
          busy={sending}
          disabled={!canSend || uploading}
          onSubmit={submit}
        />
      </div>
    </FieldErrorsContext.Provider>
  );
}
