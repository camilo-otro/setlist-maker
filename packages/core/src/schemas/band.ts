import { z } from 'zod';
import { BandScopedSchema, nullable, SyncFieldsSchema, text, UserIdSchema } from './common';

/** The longest band logo, as a data URL: about 290 KB of image. */
export const MAX_LOGO_LENGTH = 400_000;

/**
 * A band's logo, for the top of printed setlists: a PNG or JPEG as a data URL, small enough to
 * sync with the band and work offline. PNG and JPEG are what PDFs can hold. Apps shrink an image
 * to fit before saving it.
 */
export const BandLogoSchema = z
  .string()
  .max(MAX_LOGO_LENGTH)
  .regex(
    /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/,
    'Expected a PNG or JPEG data URL',
  );

/** The unit of sharing: songs, gigs and setlists all belong to one band. */
export const BandSchema = SyncFieldsSchema.extend({
  name: text(100),
  logo: nullable(BandLogoSchema),
});

export const MemberRoleSchema = z.enum(['owner', 'editor', 'viewer']);

export const BandMemberSchema = BandScopedSchema.extend({
  userId: UserIdSchema,
  displayName: text(50),
  role: MemberRoleSchema,
});

export type Band = z.infer<typeof BandSchema>;
export type BandInput = z.input<typeof BandSchema>;
export type MemberRole = z.infer<typeof MemberRoleSchema>;
export type BandMember = z.infer<typeof BandMemberSchema>;
export type BandMemberInput = z.input<typeof BandMemberSchema>;
