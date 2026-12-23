import { useEffect, useState } from 'react';
import type { CategorySpend, Money } from '@app/shared';
import { sharePercent } from '@app/shared';
import { Button, Card, ErrorNote, Switch } from '../../components/ui.js';
import { hasShareSheet } from '../../lib/platform.js';
import { SectionTitle } from '../insights/parts.js';
import { useMoney } from '../../lib/money.js';

export interface ShareCardProps {
  period: string;
  totalPaise: number;
  /** Largest first. */
  categories: CategorySpend[];
  /** "12 places" and the like. */
  facts: string[];
  cities: string[];
}

const W = 1080;
const H = 1350;
const PAD = 84;
const INK = '#172027';

/** The card as a picture. Without amounts it shows only shares and counts. */
async function draw({ period, totalPaise, categories, facts, cities }: ShareCardProps, amounts: boolean, money: Money): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  const style = getComputedStyle(document.documentElement);
  const family = style.getPropertyValue('--t-font').trim() || 'sans-serif';
  const colour = (n: number) => style.getPropertyValue(`--person-${n % 9}`).trim() || '#3cc2b0';
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;
  await Promise.all([font(800, 100), font(600, 40)].map((f) => document.fonts.load(f, `${money.symbol}0a`))).catch(() => undefined);

  /** Largest size up to `size` at which the text fits the width. */
  const text = (value: string, x: number, y: number, weight: number, size: number, max: number) => {
    let fit = size;
    do ctx.font = font(weight, fit);
    while (ctx.measureText(value).width > max && (fit -= 2) > 20);
    ctx.fillText(value, x, y, max);
  };

  ctx.fillStyle = colour(0);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK;
  text(period === 'All time' ? 'All my trips' : `My ${period}`, PAD, 170, 800, 92, W - 2 * PAD);
  let y = 330;
  if (amounts) {
    text(money(totalPaise), PAD, y, 800, 170, W - 2 * PAD);
    y += 90;
  } else y -= 70;
  text(facts.join('  ·  '), PAD, y, 600, 46, W - 2 * PAD);
  if (cities.length > 0) text(cities.join(', '), PAD, y + 66, 600, 46, W - 2 * PAD);

  const top = categories.slice(0, 5);
  const most = Math.max(1, ...top.map((c) => c.paise));
  const boxY = y + 130;
  const row = (H - 130 - boxY - 60) / 5;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(PAD - 24, boxY, W - 2 * PAD + 48, row * top.length + 60, 36);
  ctx.fill();
  top.forEach((c, i) => {
    const at = boxY + 30 + i * row;
    const value = amounts ? money(c.paise) : sharePercent(c.paise, totalPaise);
    ctx.fillStyle = INK;
    ctx.textAlign = 'right';
    text(value, W - PAD - 12, at + 56, 800, 44, 280);
    ctx.textAlign = 'left';
    text(`${c.emoji} ${c.label}`, PAD + 12, at + 56, 600, 44, 540);
    ctx.fillStyle = colour(i + 1);
    ctx.beginPath();
    ctx.roundRect(PAD + 12, at + 76, Math.max(16, (W - 2 * PAD - 24) * (c.paise / most)), 24, 10);
    ctx.fill();
  });
  ctx.fillStyle = INK;
  text('Evenly', PAD, H - 56, 800, 44, 400);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no picture'))), 'image/png'),
  );
}

/** A picture of the period to send to friends. Made here, on the device; amounts only if you say so. */
export function ShareCard(props: ShareCardProps) {
  const money = useMoney();
  const [amounts, setAmounts] = useState(false);
  const [open, setOpen] = useState(false);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const what = JSON.stringify(props);

  // Drawn ahead of the tap: a share sheet only opens straight from one.
  useEffect(() => {
    if (!open) return;
    let live = true;
    let url: string | null = null;
    setFailed(false);
    setCopied(false);
    draw(JSON.parse(what) as ShareCardProps, amounts, money).then(
      (blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        const name = props.period.toLowerCase().replaceAll(' ', '-');
        setPicture({ file: new File([blob], `evenly-${name}.png`, { type: 'image/png' }), url });
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      setPicture(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, what, amounts, money]);

  const canShare = picture !== null && hasShareSheet() && Boolean(navigator.canShare?.({ files: [picture.file] }));
  const canCopy = !canShare && typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);
  const share = () => {
    if (!picture) return;
    // Closing the share sheet rejects too; that is not a failure.
    navigator.share({ files: [picture.file] }).catch((error: Error) => error.name !== 'AbortError' && setFailed(true));
  };
  const copy = () => {
    if (!picture) return;
    navigator.clipboard.write([new ClipboardItem({ 'image/png': picture.file })]).then(
      () => setCopied(true),
      () => setFailed(true),
    );
  };
  const save = () => {
    if (!picture) return;
    const link = document.createElement('a');
    link.href = picture.url;
    link.download = picture.file.name;
    link.click();
  };

  return (
    <Card className="space-y-4">
      <SectionTitle title={`Share ${props.period === 'All time' ? 'it all' : props.period} as a picture`} hint="Amounts are left out unless you add them." />
      {!open ? (
        <Button variant="secondary" onClick={() => setOpen(true)}>Make a picture</Button>
      ) : (
        <div className="max-w-xs space-y-3">
          <div className="aspect-[4/5] overflow-hidden rounded-xl bg-track">
            {picture && <img src={picture.url} alt={`Your ${props.period} on Evenly`} className="size-full" />}
          </div>
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-base font-semibold">
            Show amounts
            <Switch checked={amounts} onChange={setAmounts} label="Show amounts" />
          </label>
          {canShare ? (
            <Button className="w-full" onClick={share}>Share</Button>
          ) : (
            <div className="flex gap-2">
              <Button className="flex-1" onClick={save} disabled={!picture}>Save picture</Button>
              {canCopy && (
                <Button variant="secondary" className="flex-1" onClick={copy} disabled={!picture}>
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              )}
            </div>
          )}
          <ErrorNote>{failed && 'That didn’t work. Try again.'}</ErrorNote>
        </div>
      )}
    </Card>
  );
}
