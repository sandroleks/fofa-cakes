// The first thing she sees: Fofa's arch from the posters, with a cake in the window.
import { useEffect, useState } from 'react';
import { noteReturn } from '../../app/returning';
import { supabase } from '../../data/client';
import { CakePicture } from '../../ui/CakePicture';
import { GoogleMark } from './GoogleMark';
import styles from './SignIn.module.css';

export function SignIn({ returnedError }: { returnedError: boolean }) {
  const [problem, setProblem] = useState(returnedError ? 'Couldn’t sign you in. Try again.' : '');
  const [opening, setOpening] = useState(false);
  // Before Google takes her away. Afterwards the app goes on from there.
  useEffect(noteReturn, []);
  // Back from Google without signing in: the browser may show this page as she left it.
  useEffect(() => {
    const back = () => setOpening(false);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);
  const signIn = async () => {
    if (opening) return;
    setOpening(true);
    setProblem('');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    // From an iPhone's home screen Google opens in a sheet over this page. If she closes it, nothing
    // tells: so the button works again by itself.
    if (!error) return void window.setTimeout(() => setOpening(false), 5000);
    setOpening(false);
    setProblem('Couldn’t open Google sign-in. Try again.');
  };
  return (
    <main className={styles.page} data-signin>
      <div className={styles.window} aria-hidden="true">
        <div className={styles.arch} />
        <CakePicture className={styles.left} cake={{ name: 'Pistachio cheesecake', type: 'cheesecake' }} size={200} />
        <CakePicture className={styles.right} cake={{ name: 'Lemon cake', type: 'cake' }} size={200} />
        <CakePicture className={styles.cake} cake={{ name: 'Strawberry cake', type: 'cake' }} size={200} />
      </div>
      <div className={styles.words}>
        <h1 className={styles.name}>Fofa</h1>
        <p className={styles.line}>Know what your cakes are worth.</p>
        <button type="button" className={styles.google} onClick={signIn} aria-busy={opening || undefined}>
          <GoogleMark />
          <span>{opening ? 'Opening Google…' : 'Sign in with Google'}</span>
        </button>
        {problem && <p role="alert" className={styles.problem}>{problem}</p>}
        <p className={styles.warm}><span>You bake with love.</span> <span>Fofa does the maths.</span></p>
      </div>
      <div data-foot />
    </main>
  );
}
