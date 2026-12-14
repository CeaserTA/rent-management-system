'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { reportsClient, type ReportTable } from '@/lib/reports-client';
import { ActionMenu, Alert, Button, Card, DataTable, DateRangeField, Field, Form, Select } from './ui';

const financialReports = [
  { type: 'rent_roll', label: 'Rent Roll / Active Contracts', period: false },
  { type: 'receivables_aging', label: 'Accounts Receivable Aging', period: false },
  { type: 'profit_and_loss', label: 'Profit and Loss by Building and Room', period: true },
  { type: 'deposit_liability', label: 'Security Deposit Liability', period: false },
  { type: 'tax_summary', label: 'Tax Summary', period: true },
  { type: 'ownership_share_summary', label: 'Owner Statements', period: true },
] as const;

const operationalReports = [
  { type: 'occupancy_utilization', label: 'Occupancy and Utilization', period: true },
  { type: 'vacancy_turnover', label: 'Vacancy and Turnover', period: true },
  { type: 'lease_expiration', label: 'Lease Expiration (30, 60, 90 days)', period: false },
] as const;

const maintenanceReport = { type: 'maintenance_cost_roi', label: 'Maintenance Cost and Rental Return', period: true } as const;
const reportOptions = [...financialReports, ...operationalReports, maintenanceReport];

export function EssentialReportsWorkspace({
  accountId,
  initialPropertyId,
  properties,
}: {
  accountId: string;
  initialPropertyId: string;
  properties: { id: string; name: string }[];
}) {
  const [reportType, setReportType] = useState<string>(financialReports[0].type);
  const [propertyId, setPropertyId] = useState(initialPropertyId);
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + '01';
  const [periodStart, setPeriodStart] = useState(monthStart);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [result, setResult] = useState<ReportTable | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const selected = reportOptions.find(({ type }) => type === reportType) ?? financialReports[0];
  const filters = {
    reportType: selected.type,
    propertyId: propertyId || undefined,
    periodStart: selected.period ? periodStart : undefined,
    periodEnd: selected.period ? periodEnd : undefined,
  };

  function clearResult() {
    setResult(null);
    setExportError('');
  }

  async function exportFile(format: 'csv' | 'pdf') {
    setExporting(true);
    setExportError('');
    try {
      await reportsClient.exportFile(accountId, filters.reportType, format, filters.periodStart, filters.periodEnd, filters.propertyId);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Unable to export this report.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <Card title="Generate a report">
        <Form
          submit="Generate report"
          cancelLabel="Reset filters"
          onCancel={() => {
            setReportType(financialReports[0].type);
            setPropertyId(initialPropertyId);
            setPeriodStart(monthStart);
            setPeriodEnd(today);
            clearResult();
          }}
          onSubmit={async () => {
            clearResult();
            if (selected.period && (!periodStart || !periodEnd || periodStart > periodEnd)) {
              throw new Error('Choose a valid start and end date.');
            }
            setResult(await reportsClient.essential(accountId, filters));
          }}
        >
          <div className="app-inline-form-grid">
            <Field label="Report">
              <Select value={reportType} onChange={(event) => { setReportType(event.target.value); clearResult(); }}>
                <optgroup label="Financial">
                  {financialReports.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
                </optgroup>
                <optgroup label="Operational">
                  {operationalReports.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
                </optgroup>
                <optgroup label="Maintenance">
                  <option value={maintenanceReport.type}>{maintenanceReport.label}</option>
                </optgroup>
              </Select>
            </Field>
            <Field label="Building">
              <Select value={propertyId} onChange={(event) => { setPropertyId(event.target.value); clearResult(); }}>
                <option value="">All authorized buildings</option>
                {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
              </Select>
            </Field>
            {selected.period && (
              <DateRangeField
                groupLabel="Report period"
                fromLabel="Period start"
                toLabel="Period end"
                fromValue={periodStart}
                toValue={periodEnd}
                onFromChange={(value) => { setPeriodStart(value); clearResult(); }}
                onToChange={(value) => { setPeriodEnd(value); clearResult(); }}
              />
            )}
          </div>
        </Form>
      </Card>
      {result && (
        <Card
          title={result.title}
          subtitle={result.description}
          action={(
            <ActionMenu label="Export report" icon={<Download size={16} />} disabled={exporting} items={[
              { label: 'Download CSV', onSelect: () => void exportFile('csv') },
              { label: 'Download PDF', onSelect: () => void exportFile('pdf') },
            ]} />
          )}
        >
          {exportError && <Alert tone="error">{exportError}</Alert>}
          <DataTable<{ id: string; cells: ReportTable['rows'][number] }>
            rows={result.rows.map((cells, index) => ({ id: String(index), cells }))}
            columns={result.headers.map((label, index) => ({
              label,
              render: ({ cells }) => cells[index] ?? '—',
            }))}
            empty="No records for this report"
            emptyDescription="Try a different building or reporting period."
          />
        </Card>
      )}
    </>
  );
}
