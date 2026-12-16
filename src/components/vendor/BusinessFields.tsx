'use client';

import { useState } from 'react';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { Field, FieldGroup, TextInput } from './fields';
import { LINK } from './bits';

type Product = (typeof PRODUCT_CODES)[number];

export function BusinessFields({
  name,
  products,
  onName,
  onProducts,
}: {
  name: string;
  products: Product[];
  onName: (name: string) => void;
  onProducts: (products: Product[]) => void;
}) {
  const [editName, setEditName] = useState(name.trim().length < 2);
  const [editProducts, setEditProducts] = useState(!products.length);
  return (
    <>
      {editName ? (
        <Field label="Business name" path="name">
          {(control) => (
            <TextInput
              {...control}
              value={name}
              maxLength={120}
              autoComplete="organization"
              enterKeyHint="next"
              placeholder="Green Gate Farm"
              onChange={(event) => onName(event.target.value)}
            />
          )}
        </Field>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 font-semibold break-words">{name}</span>
          <button className={LINK + ' min-h-11'} type="button" onClick={() => setEditName(true)}>
            Edit name
          </button>
        </div>
      )}
      {editProducts ? (
        <FieldGroup legend="What you sell" path="products">
          <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
            {PRODUCT_CODES.map((code) => (
              <label key={code} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="products"
                  value={code}
                  className="size-4 shrink-0 accent-green-700"
                  checked={products.includes(code)}
                  onChange={(event) => onProducts(event.target.checked ? [...products, code] : products.filter((item) => item !== code))}
                />
                {PRODUCT_LABELS[code]}
              </label>
            ))}
          </div>
        </FieldGroup>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">{products.map((code) => PRODUCT_LABELS[code]).join(', ')}</span>
          <button className={LINK + ' min-h-11 shrink-0'} type="button" onClick={() => setEditProducts(true)}>
            Edit products
          </button>
        </div>
      )}
    </>
  );
}
