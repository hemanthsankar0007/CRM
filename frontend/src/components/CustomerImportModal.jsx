import { FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';

function normalizeHeader(header) {
  return String(header || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
}

function mapRowToCustomer(row) {
  const entries = Object.entries(row || {}).map(([key, value]) => [normalizeHeader(key), value]);
  const object = Object.fromEntries(entries);
  const fullName =
    object.full_name
    || object.name
    || [object.first_name || object.firstname, object.last_name || object.lastname]
      .filter(Boolean)
      .join(' ')
    || 'Imported Customer';

  return {
    fullName,
    email: object.email || object.email_address || '',
    phone: object.phone || object.mobile || object.phone_number || '',
    companyName: object.company || object.company_name || object.organization || '',
    status: object.status || object.stage || 'New',
    source: object.source || 'Other',
  };
}

function parseCsvContent(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length < 2) {
    return [];
  }
  const headers = lines[0].split(',').map((item) => item.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((item) => item.trim());
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] || '';
    });
    return mapRowToCustomer(row);
  });
}

function parseJsonContent(text) {
  const parsed = JSON.parse(String(text || '[]'));
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return rows.map(mapRowToCustomer);
}

function buildPlaceholderRows(fileName, type) {
  const baseName = String(fileName || 'imported-file')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ');
  return [
    {
      fullName: `${baseName} Contact 1`,
      email: `contact1@${baseName.replace(/\s+/g, '').toLowerCase() || 'company'}.com`,
      phone: '+1 555-200-1001',
      companyName: `${baseName} Co`,
      status: 'New',
      source: type,
    },
    {
      fullName: `${baseName} Contact 2`,
      email: `contact2@${baseName.replace(/\s+/g, '').toLowerCase() || 'company'}.com`,
      phone: '+1 555-200-1002',
      companyName: `${baseName} Co`,
      status: 'Engaged',
      source: type,
    },
  ];
}

export default function CustomerImportModal({ open, onClose, onImport }) {
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importMode, setImportMode] = useState('');

  const canImport = rows.length > 0 && !importing;

  const onFileSelected = async (file) => {
    if (!file) {
      return;
    }
    setError('');
    setRows([]);
    setFileName(file.name || '');

    const extension = String(file.name || '')
      .split('.')
      .pop()
      .toLowerCase();

    try {
      if (extension === 'csv') {
        const text = await file.text();
        const parsedRows = parseCsvContent(text);
        setRows(parsedRows);
        setImportMode('csv');
        return;
      }
      if (extension === 'json') {
        const text = await file.text();
        const parsedRows = parseJsonContent(text);
        setRows(parsedRows);
        setImportMode('json');
        return;
      }

      if (extension === 'xlsx' || extension === 'pdf') {
        setRows(buildPlaceholderRows(file.name, extension.toUpperCase()));
        setImportMode(extension);
        return;
      }

      setError('Unsupported file type. Use CSV, JSON, XLSX, or PDF.');
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : 'Could not parse import file');
    }
  };

  const importSummary = useMemo(() => {
    if (!rows.length) {
      return 'Upload a file to preview records before import.';
    }
    return `${rows.length} record${rows.length === 1 ? '' : 's'} ready to import`;
  }, [rows.length]);

  if (!open) {
    return null;
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 920 }} onClick={(event) => event.stopPropagation()}>
        <div
          className="flex items-center justify-between px-6 pb-4 pt-5"
          style={{ borderBottom: '1px solid var(--card-border)' }}
        >
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
              Bulk Import Customers
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ink-muted)' }}>
              Supported formats: Excel (.xlsx), CSV, PDF, JSON
            </p>
          </div>
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="p-6" style={{ display: 'grid', gap: 14 }}>
          <label className="crm-overlay-card" style={{ cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Upload size={15} />
              <strong>Upload file</strong>
            </div>
            <p className="crm-activity-sub" style={{ marginTop: 6 }}>
              Drag and drop or click to choose a file.
            </p>
            <input
              type="file"
              accept=".csv,.json,.xlsx,.pdf"
              hidden
              onChange={(event) => onFileSelected(event.target.files?.[0] || null)}
            />
          </label>

          <div className="crm-list-item">
            <p className="crm-list-item-title">{fileName || 'No file selected'}</p>
            <p className="crm-list-item-sub">{importSummary}</p>
            {importMode === 'xlsx' ? (
              <p className="crm-list-item-sub">
                <FileSpreadsheet size={13} /> Spreadsheet preview uses placeholder rows until parser backend is wired.
              </p>
            ) : null}
            {importMode === 'pdf' ? (
              <p className="crm-list-item-sub">
                <FileText size={13} /> PDF preview uses placeholder rows until OCR parser is connected.
              </p>
            ) : null}
          </div>

          {error ? (
            <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          ) : null}

          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Company</th>
                  <th>Status</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 12).map((row, index) => (
                  <tr key={`${row.email || row.fullName}-${index}`}>
                    <td>{row.fullName}</td>
                    <td>{row.email || '-'}</td>
                    <td>{row.phone || '-'}</td>
                    <td>{row.companyName || '-'}</td>
                    <td>{row.status || 'New'}</td>
                    <td>{row.source || 'Other'}</td>
                  </tr>
                ))}
                {!rows.length ? (
                  <tr>
                    <td colSpan={6} className="crm-table-empty">
                      Import preview will appear here.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={importing}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!canImport}
              onClick={async () => {
                setImporting(true);
                setError('');
                try {
                  await onImport?.(rows);
                  onClose?.();
                } catch (importError) {
                  setError(importError instanceof Error ? importError.message : 'Import failed');
                } finally {
                  setImporting(false);
                }
              }}
            >
              {importing ? 'Importing...' : `Import ${rows.length || ''} Customers`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
