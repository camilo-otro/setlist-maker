import { ListMusic, LogIn, Mail, Users } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { EmailCodeForm } from '../band/EmailCodeDialog';
import type { Frame } from '../band/frame';
import { InviteForm } from '../band/InviteDialog';
import { JoinForm } from '../band/JoinDialog';
import { Field, inputProps } from '../components/forms';
import { reopenOnGigs } from '../layout/reopen';
import { shareFailureMessage } from '../sharing/ShareDialog';
import type { Sharing } from '../sharing/sharing';
import { useSync } from '../sharing/SyncProvider';
import { useWorkspace } from '../storage/WorkspaceProvider';

const SKIPPED_KEY = 'setlist-maker:welcome-skipped';

/** Whether this device chose to use the app without an account; storage may be off, then no. */
export function welcomeSkipped(): boolean {
  try {
    return localStorage.getItem(SKIPPED_KEY) === 'yes';
  } catch {
    return false;
  }
}

function rememberSkipped() {
  try {
    localStorage.setItem(SKIPPED_KEY, 'yes');
  } catch {
    // Without storage the welcome shows again next time, which is harmless.
  }
}

type Step =
  'choose' | 'create' | 'create-email' | 'invite' | 'join' | 'join-email' | 'sign-in' | 'no-bands';

/** The welcome screen's steps, as pages with a heading rather than dialogs. */
function WelcomeStep({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section className="welcome__step" aria-labelledby={titleId}>
      <h1 id={titleId} className="welcome__title">
        {title}
      </h1>
      {children}
    </section>
  );
}

const welcomeFrame: Frame = ({ title, children }) => (
  <WelcomeStep title={title}>{children}</WelcomeStep>
);

/**
 * The first thing a new device shows (see `Workspace.fresh`), for the two kinds of people who
 * open the app: the band's leader, who creates the band, puts it online and invites everyone;
 * and the members, who join from that invite. Both are asked for an email on the way, so a lost
 * or new device doesn't cost them the band, and someone switching devices signs in instead.
 * "Usar sin cuenta por ahora" keeps the band on this device only, as before.
 */
export function Welcome({
  joinLink,
  onFinish,
  onSkip,
  reopen = reopenOnGigs,
}: {
  /** An invite opened on this device (the /join/<token> route): joining starts straight away. */
  joinLink?: string;
  /** The band is set up on this device; show the app. */
  onFinish: () => void;
  /** Use the app without an account, on this device only. */
  onSkip: () => void;
  /** Opens the app again on a band joined or signed in to. */
  reopen?: () => void;
}) {
  const { band, sharing, persistent, storageNote } = useWorkspace();
  const [step, setStep] = useState<Step>(joinLink ? 'join' : 'choose');
  if (!sharing) return null;

  /** After the band is set up: on to the email, unless this sign-in has one already. */
  async function askForEmail(next: Step, done: () => void) {
    const email = await sharing!.identity.email().catch(() => null);
    if (email) done();
    else setStep(next);
  }

  let content: ReactNode;
  switch (step) {
    case 'choose':
      content = (
        <Choose
          onChoose={setStep}
          onSkip={() => {
            rememberSkipped();
            onSkip();
          }}
        />
      );
      break;
    case 'create':
      content = (
        <CreateBand
          sharing={sharing}
          onBack={() => setStep('choose')}
          onCreated={() => void askForEmail('create-email', () => setStep('invite'))}
        />
      );
      break;
    case 'create-email':
      content = (
        <EmailCodeForm
          sharing={sharing}
          mode="add"
          frame={welcomeFrame}
          intro={
            <>
              Administras <strong>{band.name}</strong>. Con tu correo la abres también en tus otros
              dispositivos, y no la pierdes si pierdes este.
            </>
          }
          cancelLabel="Ahora no"
          onCancel={() => setStep('invite')}
          onDone={() => setStep('invite')}
        />
      );
      break;
    case 'invite':
      content = (
        <InviteForm
          sharing={sharing}
          bandId={band.id}
          bandName={band.name}
          shared
          frame={welcomeFrame}
          onCreated={() => {}}
          onDone={onFinish}
          cancelLabel="Invitar después"
          onCancel={onFinish}
        />
      );
      break;
    case 'join':
      content = (
        <JoinForm
          sharing={sharing}
          initialLink={joinLink}
          frame={welcomeFrame}
          inBand={false}
          cancelLabel="Atrás"
          onCancel={() => setStep('choose')}
          onJoined={() => void askForEmail('join-email', reopen)}
        />
      );
      break;
    case 'join-email':
      content = (
        <EmailCodeForm
          sharing={sharing}
          mode="add"
          frame={welcomeFrame}
          intro="Con tu correo abres la banda también en tus otros dispositivos, sin pedir otra invitación, y no la pierdes si pierdes este."
          cancelLabel="Ahora no"
          onCancel={reopen}
          onDone={reopen}
        />
      );
      break;
    case 'sign-in':
      content = (
        <EmailCodeForm
          sharing={sharing}
          mode="sign-in"
          frame={welcomeFrame}
          cancelLabel="Atrás"
          onCancel={() => setStep('choose')}
          onDone={(signedIn) => (signedIn?.bandIds.length ? reopen() : setStep('no-bands'))}
        />
      );
      break;
    case 'no-bands':
      content = (
        <WelcomeStep title="Tu cuenta aún no tiene bandas">
          <p>
            Iniciaste sesión, pero ese correo no está en ninguna banda todavía. Crea la tuya, o pide
            a tu banda un enlace de invitación.
          </p>
          <div className="modal__actions">
            <button type="button" className="sm-button" onClick={() => setStep('join')}>
              Me invitaron
            </button>
            <button
              type="button"
              className="sm-button sm-button--primary"
              onClick={() => setStep('create')}
            >
              Crear mi banda
            </button>
          </div>
        </WelcomeStep>
      );
      break;
  }

  return (
    <main className="welcome">
      <div className="welcome__card">
        <p className="welcome__brand">
          <ListMusic size={18} aria-hidden="true" />
          Setlist Maker
        </p>
        {/* Before anything is set up: a band joined here would be lost when the browser closes. */}
        {!persistent && storageNote && (
          <p className="welcome__notice" role="status">
            {storageNote}
          </p>
        )}
        {content}
      </div>
    </main>
  );
}

function Choose({ onChoose, onSkip }: { onChoose: (step: Step) => void; onSkip: () => void }) {
  return (
    <WelcomeStep title="Te damos la bienvenida">
      <p>El repertorio, los toques y los setlists de tu banda, en el celular y en el computador.</p>
      <div className="welcome__choices">
        <Choice
          icon={<Users size={20} />}
          title="Voy a crear la banda"
          onClick={() => onChoose('create')}
        >
          Arma el repertorio y los toques, e invita a los demás integrantes.
        </Choice>
        <Choice
          icon={<Mail size={20} />}
          title="Me invitaron a una banda"
          onClick={() => onChoose('join')}
        >
          Alguien de la banda te mandó un enlace de invitación.
        </Choice>
        <Choice
          icon={<LogIn size={20} />}
          title="Ya uso Setlist Maker en otro dispositivo"
          onClick={() => onChoose('sign-in')}
        >
          Inicia sesión con tu correo para traer tu banda.
        </Choice>
      </div>
      <p className="welcome__skip muted">
        <button type="button" className="text-button" onClick={onSkip}>
          Usar sin cuenta por ahora
        </button>
        . Todo queda solo en este dispositivo; puedes invitar a la banda después, desde Banda.
      </p>
    </WelcomeStep>
  );
}

function Choice({
  icon,
  title,
  onClick,
  children,
}: {
  icon: ReactNode;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="welcome__choice" onClick={onClick}>
      <span className="welcome__choice-icon" aria-hidden="true">
        {icon}
      </span>
      <span>
        <span className="welcome__choice-title">{title}</span>
        <span className="welcome__choice-text">{children}</span>
      </span>
    </button>
  );
}

/** The leader's first step: the band's name and their own, then the band goes online. */
function CreateBand({
  sharing,
  onBack,
  onCreated,
}: {
  sharing: Sharing;
  onBack: () => void;
  onCreated: () => void;
}) {
  const { band, renameBand } = useWorkspace();
  const requestSync = useSync()?.requestSync;
  const [bandName, setBandName] = useState('');
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<{ band?: string; name?: string; other?: string }>({});
  const [busy, setBusy] = useState(false);

  // A device that signed in before already has a name; suggest it.
  useEffect(() => {
    let current = true;
    void sharing.identity
      .current()
      .then((me) => current && me && setName((typed) => typed || me.displayName));
    return () => {
      current = false;
    };
  }, [sharing]);

  async function create(event: FormEvent) {
    event.preventDefault();
    const found = {
      band: bandName.trim() ? undefined : 'Ponle un nombre a la banda',
      name: name.trim() ? undefined : 'Escribe el nombre con el que te conocen en la banda',
    };
    setErrors(found);
    if (found.band || found.name) return;
    setBusy(true);
    try {
      // Named first: putting the band online sends its name along.
      if (bandName.trim() !== band.name) await renameBand(bandName.trim());
      await sharing.share(name.trim());
      // Start syncing (and listening for the members who join) now, not at the next tick.
      requestSync?.();
      onCreated();
    } catch (failure) {
      setErrors({ other: shareFailureMessage(failure) });
      setBusy(false);
    }
  }

  return (
    <WelcomeStep title="Crea tu banda">
      <form className="form-grid" onSubmit={create} noValidate>
        <Field id="welcome-band" label="Nombre de la banda" error={errors.band} wide>
          <input
            {...inputProps('welcome-band', errors.band)}
            autoFocus
            maxLength={100}
            value={bandName}
            onChange={(e) => setBandName(e.target.value)}
          />
        </Field>
        <Field id="welcome-name" label="Tu nombre" error={errors.name} wide>
          <input
            {...inputProps('welcome-name', errors.name)}
            maxLength={50}
            autoComplete="nickname"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <p className="muted form-grid__wide">
          Así te verán los demás integrantes. No necesitas contraseña.
        </p>
        {errors.other && (
          <p className="sm-field__error form-grid__wide" role="alert">
            {errors.other}
          </p>
        )}
        <div className="modal__actions form-grid__wide">
          <button type="button" className="sm-button" onClick={onBack} disabled={busy}>
            Atrás
          </button>
          <button type="submit" className="sm-button sm-button--primary" disabled={busy}>
            {busy ? 'Creando la banda…' : 'Crear banda'}
          </button>
        </div>
      </form>
    </WelcomeStep>
  );
}
