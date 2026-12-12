import { useEffect, useState } from 'react';
import { Phone } from './phone/Phone';
import { Board } from './board/Board';
import { params } from './store';

function useWide(): boolean {
  const query = '(min-width: 1000px) and (min-height: 560px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/**
 * One URL. A phone gets the checks that need a person. A wide screen gets the
 * capsule wall with the same phone view docked beside it. ?phone forces the phone view.
 */
export function App() {
  const wide = useWide();
  if (wide && !params.has('phone')) return <Board />;
  return (
    <div className="solo">
      <Phone />
    </div>
  );
}
