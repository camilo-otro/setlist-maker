import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useWorkspace } from '../storage/WorkspaceProvider';
import { LogoTooBigError, readLogo } from './logoImage';

/**
 * The band's logo, which prints at the top of its setlists instead of its name. Owners choose a
 * picture; it's shrunk on this device and syncs to the band like its name.
 */
export function BandLogo({ read = readLogo }: { read?: (file: Blob) => Promise<string> }) {
  const { band, setBandLogo } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      await setBandLogo(await read(file));
    } catch (failure) {
      setError(
        failure instanceof LogoTooBigError
          ? 'Esa imagen pesa demasiado. Prueba con el logo solo, sin fondo de foto.'
          : 'No se pudo abrir esa imagen. Usa un PNG, JPG, WebP o SVG.',
      );
    } finally {
      setBusy(false);
      // Choosing the same file again should still work.
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setBusy(true);
    setError(undefined);
    try {
      await setBandLogo(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="band-logo" aria-labelledby="band-logo-title">
      <h2 id="band-logo-title" className="band-logo__title">
        Logo
      </h2>
      {band.logo ? (
        <img className="band-logo__image" src={band.logo} alt={`Logo de ${band.name}`} />
      ) : (
        <p className="muted">
          Sube el logo de la banda y saldrá arriba en los setlists impresos, en vez del nombre.
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        aria-label="Imagen del logo"
        onChange={(event) => void choose(event.target.files?.[0])}
      />
      <div className="band-logo__actions">
        <button
          type="button"
          className="sm-button"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <ImagePlus size={14} aria-hidden="true" />
          {busy ? 'Guardando…' : band.logo ? 'Cambiar logo' : 'Subir logo'}
        </button>
        {band.logo && (
          <button type="button" className="sm-button" disabled={busy} onClick={() => void remove()}>
            <Trash2 size={14} aria-hidden="true" />
            Quitar logo
          </button>
        )}
      </div>
      {error && (
        <p className="sm-field__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
