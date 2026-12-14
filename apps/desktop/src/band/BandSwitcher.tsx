import type { Band } from '@setlist/core';
import { useEffect, useState } from 'react';
import { openBand } from '../layout/reopen';
import { useWorkspace } from '../storage/WorkspaceProvider';
import { switchableBands } from '../storage/workspace';

/**
 * "Tus bandas" on the band page, for people in more than one band: every band on this device, with
 * a button to open each. Hidden while there's only the one.
 */
export function BandSwitcher() {
  const { repository, band } = useWorkspace();
  const [bands, setBands] = useState<Band[]>([]);

  // Again on rename, so the open band's new name shows here too.
  useEffect(() => {
    let current = true;
    void switchableBands(repository, band.id).then((list) => current && setBands(list));
    return () => {
      current = false;
    };
  }, [repository, band.id, band.name]);

  if (bands.length < 2) return null;
  return (
    <section className="band-switcher" aria-label="Tus bandas">
      <h2 className="band-switcher__title">Tus bandas</h2>
      <ul>
        {bands.map((each) => (
          <li key={each.id}>
            <span>{each.name}</span>
            {each.id === band.id ? (
              <span className="badge">Abierta</span>
            ) : (
              <button
                type="button"
                className="sm-button"
                aria-label={`Abrir ${each.name}`}
                onClick={() => openBand(each.id)}
              >
                Abrir
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
