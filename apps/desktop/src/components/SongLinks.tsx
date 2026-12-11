import {
  guessLinkKind,
  linkSearchUrl,
  linkSite,
  linkYoutubeId,
  readLinkUrl,
  SONG_LINK_KINDS,
  type SongLink,
  type SongLinkKind,
} from '@setlist/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { ExternalLink, FileText, Guitar, Link2, Play, Search, Video, X } from 'lucide-react';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { currentPlatform } from '../storage/workspace';

const ICONS: Record<SongLinkKind, typeof FileText> = {
  lyrics: FileText,
  chords: Guitar,
  video: Video,
  other: Link2,
};

/** Links leave the app: the browser opens them in a new tab, the desktop app hands them to the system. */
function openOutside(event: MouseEvent<HTMLAnchorElement>) {
  if (currentPlatform() !== 'desktop') return;
  event.preventDefault();
  void openUrl(event.currentTarget.href);
}

function Outside({
  href,
  className,
  label,
  onOpen,
  children,
}: {
  href: string;
  className: string;
  label?: string;
  onOpen?: () => void;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      onClick={(event) => {
        onOpen?.();
        openOutside(event);
      }}
    >
      {children}
    </a>
  );
}

function LinkName({ link }: { link: SongLink }) {
  const Icon = ICONS[link.kind];
  return (
    <>
      <Icon size={16} aria-hidden="true" />
      <span className="song-links__kind">{SONG_LINK_KINDS[link.kind]}</span>
      <span className="song-links__site">{linkSite(link.url)}</span>
    </>
  );
}

/**
 * A song's links for rehearsing: lyrics and chords open outside the app, and YouTube videos play
 * here, one at a time. The player loads only when asked for, so opening a song doesn't contact
 * YouTube.
 */
export function SongLinks({ links, title }: { links: readonly SongLink[]; title: string }) {
  const [playing, setPlaying] = useState<string | null>(null);

  return (
    <>
      {playing && (
        <div className="player player--youtube">
          {/* YouTube's player won't play without knowing which site embeds it, and the site
              sends no referrer by default: this sends just its origin, to YouTube. */}
          <iframe
            title={`Video de YouTube: ${title}`}
            src={`https://www.youtube-nocookie.com/embed/${playing}?autoplay=1`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      )}
      <ul className="song-links">
        {links.map((link) => {
          const youtubeId = linkYoutubeId(link);
          return (
            <li key={link.url} className="song-links__item">
              {youtubeId ? (
                <>
                  <button
                    type="button"
                    className="song-links__open"
                    aria-pressed={playing === youtubeId}
                    onClick={() => setPlaying(playing === youtubeId ? null : youtubeId)}
                  >
                    <LinkName link={link} />
                    <Play size={14} aria-hidden="true" className="song-links__action" />
                  </button>
                  <Outside
                    href={link.url}
                    className="icon-button"
                    label={`Abrir en YouTube: ${SONG_LINK_KINDS[link.kind]}`}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                  </Outside>
                </>
              ) : (
                <Outside href={link.url} className="song-links__open">
                  <LinkName link={link} />
                  <ExternalLink size={14} aria-hidden="true" className="song-links__action" />
                </Outside>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** A link being typed in the song form, before it's added. */
export interface LinkDraft {
  kind: SongLinkKind;
  url: string;
}

export const EMPTY_LINK_DRAFT: LinkDraft = { kind: 'lyrics', url: '' };

const MAX_LINKS = 20;

/**
 * Adds a typed link to the list, or says what's wrong with it. The song form also calls this on
 * save, so a link pasted but not added isn't lost.
 */
export function addLinkDraft(
  links: readonly SongLink[],
  draft: LinkDraft,
): { links: SongLink[] } | { error: string } {
  const url = readLinkUrl(draft.url);
  if (!url) return { error: 'Pega un enlace completo, p. ej. https://www.cifraclub.com/…' };
  if (links.some((link) => link.url === url)) return { error: 'Ese enlace ya está en la lista' };
  if (links.length >= MAX_LINKS) return { error: `Una canción tiene hasta ${MAX_LINKS} enlaces` };
  return { links: [...links, { kind: draft.kind, url }] };
}

/**
 * The song form's links: the ones the band keeps, and a row to add another. "Buscar" opens a
 * search for the song's lyrics, chords or videos outside the app, to find the version the band
 * likes and paste its link back here; the app never copies lyrics or tabs.
 */
export function SongLinksEditor({
  links,
  draft,
  song,
  error,
  onChange,
  onDraft,
}: {
  links: readonly SongLink[];
  draft: LinkDraft;
  /** The title and artist as typed, for the searches. */
  song: { title: string; artist: string };
  error?: string;
  onChange: (links: SongLink[]) => void;
  onDraft: (draft: LinkDraft) => void;
}) {
  const [addError, setAddError] = useState<string>();
  const shown = addError ?? error;

  function add() {
    const added = addLinkDraft(links, draft);
    if ('error' in added) {
      setAddError(added.error);
      return;
    }
    setAddError(undefined);
    onChange(added.links);
    onDraft({ ...draft, url: '' });
  }

  function type(url: string) {
    setAddError(undefined);
    // A pasted link from a site we know picks its kind; the band can still change it.
    const read = readLinkUrl(url);
    const guessed = read ? guessLinkKind(read) : null;
    onDraft({ kind: guessed ?? draft.kind, url });
  }

  const searchable = song.title.trim() !== '';

  return (
    <div className="sm-field song-form__wide" role="group" aria-labelledby="song-links-label">
      <span className="sm-field__label" id="song-links-label">
        Enlaces para ensayar
      </span>
      <span className="sm-field__hint muted" id="song-links-hint">
        La letra, los acordes o un video de referencia. Búscalos, elige la versión que te guste y
        pega aquí su enlace.
      </span>
      {links.length > 0 && (
        <ul className="song-links song-links--editing">
          {links.map((link) => (
            <li key={link.url} className="song-links__item">
              <Outside href={link.url} className="song-links__open">
                <LinkName link={link} />
              </Outside>
              <button
                type="button"
                className="icon-button"
                aria-label={`Quitar enlace: ${SONG_LINK_KINDS[link.kind]}, ${linkSite(link.url)}`}
                onClick={() => onChange(links.filter((other) => other !== link))}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {links.length < MAX_LINKS && (
        <>
          <div className="song-links__add">
            <select
              className="sm-input"
              aria-label="Tipo de enlace"
              value={draft.kind}
              onChange={(e) => onDraft({ ...draft, kind: e.target.value as SongLinkKind })}
            >
              {Object.entries(SONG_LINK_KINDS).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
            <input
              className="sm-input"
              type="url"
              inputMode="url"
              autoComplete="off"
              aria-label="Enlace"
              aria-invalid={shown ? true : undefined}
              aria-describedby={
                ['song-links-hint', shown && 'song-links-error'].filter(Boolean).join(' ') ||
                undefined
              }
              placeholder="Pega el enlace"
              value={draft.url}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                // Enter adds the link rather than saving the whole song.
                if (e.key !== 'Enter') return;
                e.preventDefault();
                add();
              }}
            />
            <button type="button" className="sm-button" onClick={add}>
              Agregar
            </button>
          </div>
          {searchable && (
            <p className="song-links__search muted">
              <Search size={14} aria-hidden="true" />
              Buscar:
              {(['lyrics', 'chords', 'video'] as const).map((kind) => (
                <Outside
                  key={kind}
                  href={linkSearchUrl(kind, song)}
                  className="song-links__search-link"
                  label={`Buscar ${SONG_LINK_KINDS[kind].toLowerCase()} de ${song.title}`}
                  // The search opens outside the app; picking its kind now means the link
                  // pasted back here needs no change.
                  onOpen={() => onDraft({ ...draft, kind })}
                >
                  {SONG_LINK_KINDS[kind].toLowerCase()}
                </Outside>
              ))}
            </p>
          )}
        </>
      )}
      {shown && (
        <span className="sm-field__error" id="song-links-error">
          {shown}
        </span>
      )}
    </div>
  );
}
