import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  AppointmentItem,
  AuditLogItem,
  Contact,
  LeadItem,
  OrderItem,
} from '../types.ts';

interface CrmViewProps {
  tenantId: number;
}

type CrmTab = 'contacts' | 'leads' | 'appointments' | 'orders' | 'audit';

export function CrmView({ tenantId }: CrmViewProps) {
  const [tab, setTab] = useState<CrmTab>('leads');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Add order form for deterministic Order Lookup tool
  const [orderNumber, setOrderNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [trackingCode, setTrackingCode] = useState('');

  const loadCrm = useCallback(async () => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/crm`);
      const data = await res.json();
      if (res.ok) {
        setContacts(data.contacts || []);
        setLeads(data.leads || []);
        setAppointments(data.appointments || []);
        setOrders(data.orders || []);
        setAuditLogs(data.auditLogs || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    setLoading(true);
    loadCrm();
  }, [tenantId, loadCrm]);

  const handleLeadStatusChange = async (leadId: number, status: string) => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, status } : l)),
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleEraseContact = async (contactId: number) => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/contacts/${contactId}`, {
        method: 'DELETE',
      });
      if (res.ok) await loadCrm();
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderNumber.trim() || !customerName.trim() || !itemsSummary.trim()) return;
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/orders`, {
        method: 'POST',
        body: JSON.stringify({
          orderNumber,
          customerName,
          customerPhone,
          itemsSummary,
          totalAmount: totalAmount || '0.00',
          status: 'shipped',
          trackingCode,
        }),
      });
      if (res.ok) {
        setOrderNumber('');
        setCustomerName('');
        setCustomerPhone('');
        setItemsSummary('');
        setTotalAmount('');
        setTrackingCode('');
        await loadCrm();
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-5">
      {/* Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(
            [
              ['leads', `Leads (${leads.length})`],
              ['appointments', `Appointments (${appointments.length})`],
              ['orders', `Orders (${orders.length})`],
              ['contacts', `Contacts & Privacy (${contacts.length})`],
              ['audit', `Audit Logs (${auditLogs.length})`],
            ] as Array<[CrmTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {tab === 'leads' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Lead</th>
                    <th className="px-4 py-3">Intent & Notes</th>
                    <th className="px-4 py-3">Captured</th>
                    <th className="px-5 py-3 text-right">Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-10 text-center text-xs text-slate-500">
                        No leads captured yet. Trigger the lead capture prompt in the WhatsApp
                        Simulator to populate this table automatically.
                      </td>
                    </tr>
                  ) : (
                    leads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900">{lead.name}</div>
                          <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                            {lead.phone} {lead.email ? `· ${lead.email}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="text-xs font-medium text-slate-800">{lead.intent}</div>
                          {lead.notes && (
                            <div className="mt-0.5 text-xs text-slate-500">{lead.notes}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-500 tabular-nums">
                          {new Date(lead.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <select
                            value={lead.status}
                            onChange={(e) => handleLeadStatusChange(lead.id, e.target.value)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
                          >
                            <option value="new">New</option>
                            <option value="qualified">Qualified</option>
                            <option value="booked">Booked</option>
                            <option value="won">Won</option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'appointments' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-4 py-3">Service Type</th>
                    <th className="px-4 py-3">Scheduled Slot</th>
                    <th className="px-5 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-10 text-center text-xs text-slate-500">
                        No appointments booked yet. Ask the WhatsApp AI agent to book a slot.
                      </td>
                    </tr>
                  ) : (
                    appointments.map((appt) => (
                      <tr key={appt.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900">{appt.customerName}</div>
                          <div className="font-mono text-xs text-slate-500 tabular-nums">
                            {appt.customerPhone}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-800">{appt.serviceType}</td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-800 tabular-nums">
                          {appt.scheduledFor}
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs font-semibold capitalize text-emerald-700">
                          {appt.status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'orders' && (
            <div>
              <form
                onSubmit={handleAddOrder}
                className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-6"
              >
                <input
                  type="text"
                  required
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="Order # (ORD-9001)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-emerald-600 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={itemsSummary}
                  onChange={(e) => setItemsSummary(e.target.value)}
                  placeholder="Items summary"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs sm:col-span-2 focus:border-emerald-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={trackingCode}
                  onChange={(e) => setTrackingCode(e.target.value)}
                  placeholder="Tracking code"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Order
                </button>
              </form>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Order #</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3">Tracking</th>
                      <th className="px-5 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                          {ord.orderNumber}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-800">
                          <div>{ord.customerName}</div>
                          <div className="font-mono text-slate-500">{ord.customerPhone}</div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          {ord.itemsSummary}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                          {ord.trackingCode || '—'}
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs font-semibold capitalize text-slate-900">
                          {ord.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'contacts' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Contact</th>
                    <th className="px-4 py-3">Language</th>
                    <th className="px-4 py-3">WhatsApp Opt-In / DND (CR-03)</th>
                    <th className="px-5 py-3 text-right">DPDP / GDPR Erasure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {contacts.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{c.name}</div>
                        <div className="font-mono text-xs text-slate-500 tabular-nums">
                          {c.phone} {c.email ? `· ${c.email}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">{c.language}</td>
                      <td className="px-4 py-3.5 text-xs">
                        {c.dnd ? (
                          <span className="font-semibold text-red-700">
                            Opted Out · DND Active
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700">
                            Opted In · Eligible
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleEraseContact(c.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3 w-3" />
                          Erase Contact
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'audit' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-800">{log.actorEmail}</td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900">
                        {log.action}
                      </td>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500 max-w-md truncate">
                        {log.detailsJson}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
