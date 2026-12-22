"use client";
import {X,Copy} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogClose,DialogTitle,DialogDescription,DialogTrigger} from '@/components/ui/dialog';
import {usePromptContents} from './inline-prompt';
import type {PromptContext} from '@/lib/prompt';
export {makePrompt,prompt,type PromptContext} from '@/lib/prompt';
export default function OvernightPrompt({taskId,context}:{taskId?:string;context?:PromptContext}){
 const {contents,currentOrigin,text,copyButton,error,copied}=usePromptContents({taskId,context});
 if(!taskId)return <div className="copy-prompt">{contents}</div>;
 return <Dialog>
  <DialogTrigger asChild><Button className="tech-button solid" onClick={currentOrigin}>Get task prompt <Copy size={16} aria-hidden="true"/></Button></DialogTrigger>
  <DialogContent className="agent-prompt-dialog" showCloseButton={false}>
   <div className="reader-heading">
    <DialogTitle>Full task prompt</DialogTitle>
    <DialogClose className="reader-close"><X size={17} aria-hidden="true"/>Close</DialogClose>
   </div>
   <DialogDescription className="sr-only">Read or copy the prompt for {context?.title||'this task'}.</DialogDescription>
   <pre tabIndex={0} aria-label="Task prompt for manual copying">{text}</pre>
   <div className="reader-footer">
    <p role="status">{error?'Select and copy the prompt above.':copied?'Prompt copied.':''}</p>
    {copyButton}
   </div>
  </DialogContent>
 </Dialog>;
}
