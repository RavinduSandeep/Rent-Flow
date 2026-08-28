import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/db/database';
import { Button, Card, CardBody, EmptyState, Input, PageHeader } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { AssetStatusBadge } from '@/components/StatusBadges';
import { QrScanner } from '@/components/QrScanner';
import type { InventoryAsset, Item, Rental, Customer } from '@/domain/types';

interface ScanResult {
  item?: Item;
  asset?: InventoryAsset;
  rental?: Rental;
  customer?: Customer;
}

// Scan an equipment QR/barcode and show live status + quick actions (§39).
export function ScanPage() {
  const navigate = useNavigate();
  const [scan, setScan] = useState(false);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [notFound, setNotFound] = useState(false);

  async function resolve(raw: string) {
    const v = raw.trim();
    setNotFound(false);
    // Try rental
    const rn = v.replace(/^RENTAL:/i, '');
    const rental = await db.rentals.where('rental_no').equalsIgnoreCase(rn).first();
    if (rental) {
      const customer = await db.customers.get(rental.customer_id);
      setResult({ rental, customer });
      return;
    }
    // Try asset by code
    const asset = await db.inventory_assets.where('asset_code').equalsIgnoreCase(v).first();
    if (asset) {
      const item = await db.items.get(asset.item_id);
      const r = asset.current_rental_id ? await db.rentals.get(asset.current_rental_id) : undefined;
      const customer = asset.current_customer_id ? await db.customers.get(asset.current_customer_id) : undefined;
      setResult({ asset, item, rental: r, customer });
      return;
    }
    // Try item by qr/sku/barcode
    const iv = v.replace(/^ITEM:/i, '');
    const item = await db.items.filter((i) => i.qr_value === v || i.sku.toLowerCase() === iv.toLowerCase() || i.barcode === v).first();
    if (item) { setResult({ item }); return; }
    setResult(null);
    setNotFound(true);
  }

  return (
    <div>
      <PageHeader title="Scan Equipment" actions={<Button onClick={() => setScan(true)}>Open Camera</Button>} />
      <Card className="mb-4">
        <CardBody className="flex gap-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type asset code / rental no / SKU…" onKeyDown={(e) => e.key === 'Enter' && resolve(text)} />
          <Button variant="secondary" onClick={() => resolve(text)}>Find</Button>
        </CardBody>
      </Card>

      {notFound && <EmptyState title="No match" hint="Nothing found for that code." />}

      {result && (
        <Card>
          <CardBody className="space-y-3">
            {result.item && (
              <div className="flex items-center justify-between">
                <ItemName en={result.item.name_en} si={result.item.name_si} sub={result.item.sku} />
                {result.asset && <AssetStatusBadge status={result.asset.status} />}
              </div>
            )}
            {result.asset && <p className="text-sm text-slate-600">Asset: <span className="font-mono">{result.asset.asset_code}</span> · Serial {result.asset.serial_number || '—'}</p>}
            {result.rental && (
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <p>Rental: <span className="font-mono">{result.rental.rental_no}</span> · {result.rental.status.replace(/_/g, ' ')}</p>
                {result.customer && <p>Customer: {result.customer.company_name || result.customer.full_name} · {result.customer.primary_phone}</p>}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {result.rental && <Button onClick={() => navigate(`/rentals/${result.rental!.id}`)}>View Rental</Button>}
              {result.rental && <Button variant="secondary" onClick={() => navigate(`/returns/${result.rental!.id}`)}>Process Return</Button>}
              {result.customer && <Button variant="secondary" onClick={() => navigate(`/customers/${result.customer!.id}`)}>View Customer</Button>}
              {result.item && !result.rental && <Button variant="secondary" onClick={() => navigate(`/inventory?focus=${result.item!.id}`)}>View in Inventory</Button>}
            </div>
          </CardBody>
        </Card>
      )}

      <QrScanner open={scan} onClose={() => setScan(false)} onScan={(t) => { setText(t); resolve(t); }} />
    </div>
  );
}
