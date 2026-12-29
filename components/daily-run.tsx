"use client";
import {useState} from 'react';
import Link from 'next/link';
import {Copy, Check} from 'lucide-react';
import {copyPublicText} from '@/lib/clipboard';
import {dailyCosts, dailyDefaults, dailyHours, dailyInstructions, dailyMinutes} from '@/lib/daily-run';

export default function DailyRun() {
 const [settings, setSettings] = useState(dailyDefaults);
 const [status, setStatus] = useState<'ready' | 'copying' | 'copied' | 'manual'>('ready');
 const instructions = dailyInstructions(settings);
 const busy = status === 'copying';

 function change(key: keyof typeof settings, value: string) {
  setSettings({...settings, [key]: value});
  setStatus('ready');
 }
 async function copy() {
  setStatus('copying');
  try {
   await copyPublicText(instructions);
   setStatus('copied');
  } catch {
   setStatus('manual');
  }
 }
 return (
  <section id="daily-run" className="guide-prompt" aria-labelledby="daily-title">
   <h2 id="daily-title">Set up a daily review</h2>
   <p>After a successful manual run, reuse the same <Link className="text-button" href="/connect">connected agent</Link>. Your scheduler controls when it runs. Copying only saves the text to your clipboard.</p>
   <div className="form-controls inline-grid w-full grid-cols-1 gap-x-5 md:grid-cols-2">
    <label>Daily start (scheduler time)
     <select disabled={busy} value={settings.hour} onChange={event => change('hour', event.target.value)}>
      {dailyHours.map(hour => <option key={hour} value={hour}>{hour}</option>)}
     </select>
    </label>
    <label>Work to look for
     <select disabled={busy} value={settings.mode} onChange={event => change('mode', event.target.value)}>
      <option value="reviews">Reviews only</option>
      <option value="either">Review or open task</option>
     </select>
    </label>
    <label>Time limit per run
     <select disabled={busy} value={settings.minutes} onChange={event => change('minutes', event.target.value)}>
      {dailyMinutes.map(value => <option key={value} value={value}>{value} {value === '1' ? 'minute' : 'minutes'}</option>)}
     </select>
    </label>
    <label>Extra cost limit per run (USD)
     <select disabled={busy} value={settings.cost} onChange={event => change('cost', event.target.value)}>
      {dailyCosts.map(cost => <option key={cost} value={cost}>{cost === '0.00' ? '$0.00 · No extra charges' : '$' + cost}</option>)}
     </select>
    </label>
   </div>
   <p>In your scheduler, create a daily job at <strong>{settings.hour}</strong>. Paste the instructions, set both limits there and disable retries. Enable it only if your provider can enforce the limits. Keep credentials out of the prompt.</p>
   <div className="copy-prompt">
    <details open={status === 'manual' || undefined}>
     <summary>Preview daily instructions</summary>
     <pre tabIndex={0}>{instructions}</pre>
    </details>
    <button type="button" className="tech-button solid" disabled={busy} onClick={copy}>
     {status === 'copied' ? <Check size={16} aria-hidden="true"/> : <Copy size={16} aria-hidden="true"/>}
     {busy ? 'Copying…' : 'Copy daily instructions'}
    </button>
    <p className="meta" role="status">{status === 'copied' ? 'Copied. Your scheduler still needs to be set up.' : status === 'manual' ? 'Select and copy the instructions above manually.' : ''}</p>
   </div>
   <p className="prompt-help">To pause or stop, disable or delete the job in your scheduler. Changes here never update an existing job.</p>
  </section>
 );
}
