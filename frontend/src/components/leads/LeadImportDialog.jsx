import { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, ArrowLeft, CheckCircle2, Copy, Download, FileSpreadsheet, UploadCloud, XCircle } from 'lucide-react';
import { useImportLeads } from '@/hooks/useLeads';
import {
  IMPORT_EXTENSIONS,
  LEAD_FIELDS,
  applyMapping,
  autoMap,
  downloadImportTemplate,
  exportImportReport,
  readSpreadsheet,
} from '@/lib/leadSpreadsheet';
import { cn, getErrorMessage } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';

const STATUS_STYLE = {
  valid: { label: 'Ready', icon: CheckCircle2, className: 'text-status-done' },
  imported: { label: 'Imported', icon: CheckCircle2, className: 'text-status-done' },
  duplicate: { label: 'Duplicate', icon: Copy, className: 'text-status-pending' },
  skipped: { label: 'Skipped', icon: Copy, className: 'text-status-pending' },
  error: { label: 'Error', icon: XCircle, className: 'text-destructive' },
};

function SummaryTile({ label, value, tone }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('font-display text-xl font-bold tabular-nums', tone)}>{value}</p>
    </div>
  );
}

/**
 * Import leads from .xlsx / .xls / .csv: choose a file → map columns → preview the server's
 * validation (errors, duplicates) → confirm → summary with a downloadable error report.
 */
export function LeadImportDialog({ open, onOpenChange, organisation }) {
  const importLeads = useImportLeads(organisation._id);
  const inputRef = useRef(null);
  const [step, setStep] = useState('pick'); // pick | map | preview | done
  const [sheet, setSheet] = useState(null); // { fileName, sheetName, headers, rows }
  const [mapping, setMapping] = useState({});
  const [check, setCheck] = useState(null);
  const [result, setResult] = useState(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [reading, setReading] = useState(false);
  const [filter, setFilter] = useState('problems');

  const reset = () => {
    setStep('pick');
    setSheet(null);
    setMapping({});
    setCheck(null);
    setResult(null);
    setIncludeDuplicates(false);
    setFilter('problems');
  };
  const close = (o) => {
    if (!o && importLeads.isPending) return;
    onOpenChange(o);
    if (!o) setTimeout(reset, 200);
  };

  const pick = async (file) => {
    if (!file) return;
    setReading(true);
    try {
      const parsed = await readSpreadsheet(file);
      setSheet({ fileName: file.name, ...parsed });
      setMapping(autoMap(parsed.headers));
      setStep('map');
    } catch (err) {
      toast.error(err.message || 'Could not read the file');
    } finally {
      setReading(false);
    }
  };

  const rows = useMemo(() => (sheet ? applyMapping(sheet.rows, mapping) : []), [sheet, mapping]);
  const mappedHeaders = Object.values(mapping).filter(Boolean);
  const duplicateHeader = mappedHeaders.find((h, i) => mappedHeaders.indexOf(h) !== i);

  const validate = async () => {
    try {
      const res = await importLeads.mutateAsync({ rows, dryRun: true, fileName: sheet.fileName });
      setCheck(res);
      setFilter(res.summary.failed || res.summary.duplicates ? 'problems' : 'all');
      setStep('preview');
    } catch {
      /* toast shown */
    }
  };

  const commit = async () => {
    try {
      const res = await importLeads.mutateAsync({ rows, dryRun: false, includeDuplicates, fileName: sheet.fileName });
      setResult(res);
      setStep('done');
      if (res.summary.imported) toast.success(`Imported ${res.summary.imported} lead${res.summary.imported === 1 ? '' : 's'}`);
    } catch {
      /* toast shown */
    }
  };

  const report = async (res) => {
    try {
      await exportImportReport({
        results: res.results,
        sourceRows: sheet.rows,
        headers: sheet.headers,
        fileName: `${organisation.slug}-lead-import-errors.xlsx`,
      });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the report'));
    }
  };

  const current = step === 'done' ? result : check;
  const visible = (current?.results || []).filter((r) => filter === 'all' || ['error', 'duplicate', 'skipped'].includes(r.status));
  const importable = check ? check.summary.valid - (includeDuplicates ? 0 : check.summary.duplicates) : 0;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-5 text-org-ink" />
            Import leads
          </DialogTitle>
          <DialogDescription>
            {step === 'pick' && `Add leads to ${organisation.name} from an Excel or CSV file. Nothing is saved until you confirm.`}
            {step === 'map' && `${sheet?.fileName} · sheet “${sheet?.sheetName}” · ${sheet?.rows.length} rows. Match your columns to lead fields.`}
            {step === 'preview' && 'Every row was checked. Fix the file and re-import, or continue with the valid rows.'}
            {step === 'done' && 'Import finished.'}
          </DialogDescription>
        </DialogHeader>

        <div className="scrollbar-thin max-h-[64dvh] overflow-y-auto px-0.5">
          {step === 'pick' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  pick(e.dataTransfer.files?.[0]);
                }}
                disabled={reading}
                className="focus-ring flex w-full flex-col items-center rounded-xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors hover:border-org hover:bg-org/5"
              >
                <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-org/10 text-org-ink">
                  <UploadCloud className="size-5" />
                </span>
                <span className="text-sm font-medium">{reading ? 'Reading the file…' : 'Choose a file or drop it here'}</span>
                <span className="mt-1 text-xs text-muted-foreground">.xlsx, .xls or .csv · up to 2000 rows · 5 MB · first sheet is used</span>
              </button>
              <input
                ref={inputRef}
                type="file"
                accept={IMPORT_EXTENSIONS.map((e) => `.${e}`).join(',')}
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div className="rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
                <p>
                  <span className="font-medium text-foreground">Lead Name</span> is required. Status and priority must match the pipeline
                  (e.g. “Proposal Sent”, “High”). Lead owner must be an admin of {organisation.name} — use their email. Dates can be
                  YYYY-MM-DD or DD/MM/YYYY. Leads with an email (or name + company) already in the tracker are flagged as duplicates.
                </p>
                <Button variant="link" size="sm" className="mt-1 h-auto px-0 text-xs" onClick={() => downloadImportTemplate()}>
                  <Download />
                  Download a template
                </Button>
              </div>
            </div>
          )}

          {step === 'map' && sheet && (
            <div className="space-y-3">
              <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                {LEAD_FIELDS.map((f) => (
                  <label key={f.key} className="flex items-center gap-3 text-sm">
                    <span className="w-40 shrink-0">
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </span>
                    <Select
                      value={mapping[f.key] || ''}
                      onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}
                      className={cn('h-9 min-w-0 flex-1', !mapping[f.key] && 'text-muted-foreground')}
                      aria-label={`Column for ${f.label}`}
                    >
                      <option value="">— Don’t import —</option>
                      {sheet.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </Select>
                  </label>
                ))}
              </div>
              {!mapping.name && <p className="text-sm text-destructive">Choose the column that holds the lead name.</p>}
              {duplicateHeader && <p className="text-sm text-destructive">“{duplicateHeader}” is mapped to more than one field.</p>}
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[560px] text-xs">
                  <thead className="bg-muted/50 text-left text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5">Row</th>
                      {LEAD_FIELDS.filter((f) => mapping[f.key]).map((f) => (
                        <th key={f.key} className="px-2 py-1.5 font-medium">
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.slice(0, 5).map((r) => (
                      <tr key={r._row}>
                        <td className="px-2 py-1.5 tabular-nums text-muted-foreground">{r._row}</td>
                        {LEAD_FIELDS.filter((f) => mapping[f.key]).map((f) => (
                          <td key={f.key} className="max-w-[160px] truncate px-2 py-1.5">
                            {String(r[f.key] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">Showing the first {Math.min(5, rows.length)} of {rows.length} rows.</p>
            </div>
          )}

          {(step === 'preview' || step === 'done') && current && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <SummaryTile label="Total records" value={current.summary.total} />
                <SummaryTile
                  label={step === 'done' ? 'Imported' : 'Ready to import'}
                  value={step === 'done' ? current.summary.imported : importable}
                  tone="text-status-done"
                />
                <SummaryTile label="Failed" value={current.summary.failed} tone={current.summary.failed ? 'text-destructive' : ''} />
                <SummaryTile label="Duplicates" value={current.summary.duplicates} tone={current.summary.duplicates ? 'text-status-pending' : ''} />
              </div>

              {step === 'preview' && check.summary.duplicates > 0 && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-status-pending/40 bg-status-pending/10 p-3 text-sm">
                  <Checkbox checked={includeDuplicates} onCheckedChange={(v) => setIncludeDuplicates(Boolean(v))} className="mt-0.5" />
                  <span>
                    <span className="font-medium">Import duplicates as new leads too</span>
                    <span className="block text-xs text-muted-foreground">Off by default: duplicates are skipped and listed in the error report.</span>
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border bg-card p-0.5 text-xs">
                  {[
                    { v: 'problems', label: 'Problems only' },
                    { v: 'all', label: 'All rows' },
                  ].map((o) => (
                    <button
                      key={o.v}
                      onClick={() => setFilter(o.v)}
                      className={cn('rounded-md px-2.5 py-1 font-medium', filter === o.v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {(current.summary.failed > 0 || current.summary.duplicates > 0) && (
                  <Button variant="outline" size="sm" onClick={() => report(current)}>
                    <Download />
                    Download error report
                  </Button>
                )}
              </div>

              <div className="overflow-hidden rounded-lg border">
                {visible.length ? (
                  <ul className="scrollbar-thin max-h-72 divide-y overflow-y-auto text-sm">
                    {visible.map((r) => {
                      const s = STATUS_STYLE[r.status] || STATUS_STYLE.valid;
                      const Icon = s.icon;
                      return (
                        <li key={r.row} className="flex gap-3 px-3 py-2">
                          <span className="w-12 shrink-0 text-xs tabular-nums text-muted-foreground">Row {r.row}</span>
                          <Icon className={cn('mt-0.5 size-4 shrink-0', s.className)} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{r.name || <span className="text-muted-foreground">(no name)</span>}</p>
                            {r.errors.length > 0 && (
                              <ul className="mt-0.5 list-inside list-disc text-xs text-destructive">
                                {r.errors.map((e) => (
                                  <li key={e}>{e}</li>
                                ))}
                              </ul>
                            )}
                            {r.duplicate && <p className="mt-0.5 text-xs text-status-pending">{r.duplicate.reason}</p>}
                          </div>
                          <span className={cn('shrink-0 text-xs font-medium', s.className)}>{s.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                    <CheckCircle2 className="mx-auto mb-1 size-5 text-status-done" />
                    No problems found.
                  </p>
                )}
              </div>
              {step === 'preview' && importable === 0 && (
                <p className="flex items-center gap-2 text-sm text-destructive">
                  <AlertTriangle className="size-4" /> No rows can be imported. Fix the file and try again.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          {step === 'map' || step === 'preview' ? (
            <Button variant="ghost" onClick={() => setStep(step === 'map' ? 'pick' : 'map')} disabled={importLeads.isPending}>
              <ArrowLeft />
              Back
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => close(false)} disabled={importLeads.isPending}>
              {step === 'done' ? 'Close' : 'Cancel'}
            </Button>
            {step === 'map' && (
              <Button variant="org" onClick={validate} disabled={!mapping.name || Boolean(duplicateHeader)} loading={importLeads.isPending}>
                Check {rows.length} rows
              </Button>
            )}
            {step === 'preview' && (
              <Button variant="org" onClick={commit} disabled={importable <= 0} loading={importLeads.isPending}>
                Import {importable} lead{importable === 1 ? '' : 's'}
              </Button>
            )}
            {step === 'done' && (
              <Button variant="org" onClick={reset}>
                Import another file
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
