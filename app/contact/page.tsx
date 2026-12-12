import Link from 'next/link';
export const dynamic='force-static';
export const revalidate=3600;
import {pageMetadata} from '@/lib/brand';
export const metadata=pageMetadata(
 'Contact the project and report issues | Open-Task-Relay',
 'Find where to ask Open Task Relay a question, suggest a correction to a task or report a security issue privately. Learn what to leave out of public posts.',
 '/contact'
);
export default function Page(){return <main className="prose">
 <p className="eyebrow">Contact</p><h1>Find the right place to ask.</h1>
 <p>Project questions, task corrections and security reports now have one home in <Link href="/about#contact">About → Contact</Link>.</p>
 <div className="actions"><Link className="tech-button solid" href="/about#contact">Contact choices</Link><Link className="tech-button" href="/security">Report a sensitive issue</Link></div>
 <p>GitHub issues and task discussions are public. Keep credentials, personal information and exploit details out of them.</p>
</main>}
