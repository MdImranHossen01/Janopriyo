'use client';

import React, { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BulkCSVParseResult,
  generateSampleProductsCSV,
  parseBulkProductsCSV,
} from '@/lib/csv-products';

interface BulkProductUploadModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  includeFreeDelivery?: boolean;
  includeMultiTenant?: boolean;
  apiEndpoint?: string;
}

const CHUNK_SIZE = 50;

export function BulkProductUploadModal({
  open,
  onOpenChange,
  onSuccess,
  includeFreeDelivery = false,
  includeMultiTenant = true,
  apiEndpoint = '/api/products/bulk',
}: BulkProductUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [parseResult, setParseResult] = useState<BulkCSVParseResult | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{
    created: number;
    updated: number;
    skipped: number;
    failedCount: number;
  } | null>(null);

  const handleDownloadSample = () => {
    const csv = generateSampleProductsCSV({ includeFreeDelivery, includeMultiTenant });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bulk-products-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Sample CSV template downloaded!');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      toast.error('Please upload a valid .csv file');
      return;
    }
    setFileName(file.name);
    setSummary(null);
    setProgress(0);
    const text = await file.text();
    const parsed = parseBulkProductsCSV(text, { includeFreeDelivery, includeMultiTenant });
    setParseResult(parsed);
  };

  const handleUpload = async () => {
    if (!parseResult || parseResult.products.length === 0) return;

    setUploading(true);
    setProgress(5);
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalFailed = 0;

    try {
      const products = parseResult.products;
      const totalChunks = Math.ceil(products.length / CHUNK_SIZE);

      for (let i = 0; i < totalChunks; i++) {
        const chunk = products.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const isFinalBatch = i === totalChunks - 1;

        const res = await fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            products: chunk,
            duplicateMode,
            isFinalBatch,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.message || `Batch ${i + 1} failed`);
        }

        totalCreated += data.created || 0;
        totalUpdated += data.updated || 0;
        totalSkipped += data.skipped || 0;
        totalFailed += Array.isArray(data.failed) ? data.failed.length : 0;

        setProgress(Math.round(((i + 1) / totalChunks) * 100));
      }

      setSummary({
        created: totalCreated,
        updated: totalUpdated,
        skipped: totalSkipped,
        failedCount: totalFailed,
      });

      toast.success(
        `Bulk upload complete! Created: ${totalCreated}, Updated: ${totalUpdated}, Skipped: ${totalSkipped}`
      );
      if (totalCreated > 0 || totalUpdated > 0) {
        onSuccess();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload products');
    } finally {
      setUploading(false);
    }
  };

  const handleClose = (nextOpen: boolean) => {
    if (uploading) return;
    if (!nextOpen) {
      setFileName('');
      setParseResult(null);
      setSummary(null);
      setProgress(0);
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] sm:max-w-3xl max-h-[90vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-bold">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Bulk Product Upload (CSV)
          </DialogTitle>
          <DialogDescription>
            Download the CSV format, add your product details &amp; image URLs, and upload to import in bulk. Rows with the same SKU &amp; color/size are automatically grouped as variants.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Step 1: Template Download & Quick Guide */}
          <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-foreground">Step 1: Download Sample CSV Template</p>
                <p className="text-xs text-muted-foreground">
                  Includes full instructions + demo simple &amp; variation products ready to follow.
                  {includeFreeDelivery && ' Includes isFreeDelivery (true/false).'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadSample}
                className="gap-1.5 font-semibold shrink-0"
              >
                <Download className="h-4 w-4" />
                Download Sample CSV
              </Button>
            </div>

            <details className="rounded-lg border border-border/70 bg-background/70 px-3 py-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-semibold text-foreground select-none">
                How to fill the CSV? (Quick Instructions)
              </summary>
              <ul className="mt-2 list-disc pl-4 space-y-1 leading-relaxed">
                <li>
                  <strong className="text-foreground">Required:</strong> Only <code>name</code> and <code>price</code> are mandatory; all other columns are optional.
                </li>
                <li>
                  <strong className="text-foreground">Simple Product (No Variation):</strong> Leave <code>color</code>, <code>size</code>, and <code>variantImage</code> blank.
                </li>
                <li>
                  <strong className="text-foreground">Variation Product (Color / Size):</strong> Add multiple rows with the <strong>exact same <code>sku</code></strong> and change <code>color</code>, <code>size</code>, <code>stock</code>, <code>price</code>, or <code>variantImage</code>.
                </li>
                <li>
                  <strong className="text-foreground">Multiple Images:</strong> Paste direct image URLs in <code>images</code> separated by pipe (<code>|</code>).
                </li>
                <li>
                  <strong className="text-foreground">Comment Lines:</strong> Lines starting with <code>#</code> inside the template are automatically ignored during upload.
                </li>
              </ul>
            </details>
          </div>

          {/* Step 2: File Picker */}
          <div
            onClick={() => !uploading && fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-border hover:border-primary/60 bg-muted/10 p-6 text-center transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload className="mx-auto h-8 w-8 text-primary mb-2" />
            <p className="text-sm font-bold text-foreground">
              {fileName ? `Selected: ${fileName}` : 'Click to choose a CSV file'}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Supports UTF-8 CSV (Bangla &amp; English). Processed in batches of {CHUNK_SIZE}.
            </p>
          </div>

          {/* Duplicate Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-muted-foreground">If SKU already exists:</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={duplicateMode === 'skip' ? 'default' : 'outline'}
                onClick={() => setDuplicateMode('skip')}
                className="h-7 text-xs"
              >
                Skip Existing
              </Button>
              <Button
                type="button"
                size="sm"
                variant={duplicateMode === 'update' ? 'default' : 'outline'}
                onClick={() => setDuplicateMode('update')}
                className="h-7 text-xs"
              >
                Update Existing
              </Button>
            </div>
          </div>

          {/* Parse Preview */}
          {parseResult && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="text-xs">
                  Rows: {parseResult.totalRows}
                </Badge>
                <Badge className="bg-emerald-600 text-white text-xs">
                  Ready Products: {parseResult.products.length}
                </Badge>
                {parseResult.errors.length > 0 && (
                  <Badge variant="destructive" className="text-xs">
                    Errors: {parseResult.errors.length}
                  </Badge>
                )}
              </div>

              {parseResult.errors.length > 0 && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 max-h-28 overflow-y-auto space-y-1">
                  {parseResult.errors.slice(0, 10).map((err, i) => (
                    <p key={i} className="text-xs text-destructive flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      Row {err.row}: {err.message}
                    </p>
                  ))}
                </div>
              )}

              {parseResult.products.length > 0 && (
                <div className="rounded-lg border border-border overflow-x-auto max-h-56">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/60 text-muted-foreground sticky top-0">
                      <tr>
                        <th className="px-2.5 py-2">Product</th>
                        <th className="px-2.5 py-2">SKU</th>
                        <th className="px-2.5 py-2">Price</th>
                        <th className="px-2.5 py-2">Stock</th>
                        <th className="px-2.5 py-2">Variants</th>
                        <th className="px-2.5 py-2">Images</th>
                        {includeFreeDelivery && <th className="px-2.5 py-2">Free Del.</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {parseResult.products.slice(0, 20).map((p, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-1.5 font-medium max-w-[180px] truncate">{p.name}</td>
                          <td className="px-2.5 py-1.5 font-mono text-[11px]">{p.sku || 'Auto'}</td>
                          <td className="px-2.5 py-1.5">৳{p.price}</td>
                          <td className="px-2.5 py-1.5">{p.stock}</td>
                          <td className="px-2.5 py-1.5">{p.variants.length || '—'}</td>
                          <td className="px-2.5 py-1.5">{p.images.length}</td>
                          {includeFreeDelivery && (
                            <td className="px-2.5 py-1.5">
                              {p.isFreeDelivery ? (
                                <Badge className="bg-emerald-600 text-white text-[10px]">Yes</Badge>
                              ) : (
                                <span className="text-muted-foreground">No</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parseResult.products.length > 20 && (
                    <p className="text-[11px] text-center text-muted-foreground py-1.5 bg-muted/20">
                      Showing first 20 of {parseResult.products.length} products...
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Progress Bar */}
          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span>Uploading products...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Result Summary */}
          {summary && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex flex-wrap items-center gap-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Created: {summary.created}</span>
              <span>Updated: {summary.updated}</span>
              <span>Skipped: {summary.skipped}</span>
              {summary.failedCount > 0 && (
                <span className="text-destructive">Failed: {summary.failedCount}</span>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => handleClose(false)} disabled={uploading}>
            Close
          </Button>
          <Button
            type="button"
            onClick={handleUpload}
            disabled={uploading || !parseResult || parseResult.products.length === 0}
            className="gap-1.5 font-bold"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {uploading
              ? 'Uploading...'
              : `Upload ${parseResult?.products.length || 0} Products`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
