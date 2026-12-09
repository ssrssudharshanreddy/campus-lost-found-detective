import { useMemo } from 'react';
import { Building2, Clock, Filter, MapPin, Navigation, ShieldCheck } from 'lucide-react';
import type { CampusZoneResponse, ItemResponse, SafeHandoffDeskResponse } from '../types';
import { formatCampusZone } from '../utils/formatters';

interface ZoneCounts {
  active: number;
  lost: number;
  found: number;
  recovered: number;
}

interface CampusZoneMapProps {
  zones: CampusZoneResponse[];
  desks: SafeHandoffDeskResponse[];
  items: ItemResponse[];
  selectedZone: string;
  onFilterByZone: (zoneId: string) => void;
}

/** Interactive accessible Campus Zones spatial overview & 5 staffed Safe-Handoff Desks directory. */
export function CampusZoneMap({
  zones,
  desks,
  items,
  selectedZone,
  onFilterByZone,
}: CampusZoneMapProps) {
  const countsByZone = useMemo(() => {
    const map = new Map<string, ZoneCounts>();
    for (const zone of zones) {
      map.set(zone.id, { active: 0, lost: 0, found: 0, recovered: 0 });
    }
    for (const item of items) {
      const current = map.get(item.campus_zone) ?? {
        active: 0,
        lost: 0,
        found: 0,
        recovered: 0,
      };
      if (item.status === 'recovered') {
        current.recovered += 1;
      } else {
        current.active += 1;
        if (item.item_type === 'lost') current.lost += 1;
        if (item.item_type === 'found') current.found += 1;
      }
      map.set(item.campus_zone, current);
    }
    return map;
  }, [zones, items]);

  return (
    <div className="space-y-8">
      <section aria-labelledby="campus-zones-heading">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="campus-zones-heading" className="text-lg font-bold text-slate-900">
              Campus Zones Directory &amp; Spatial Activity
            </h2>
            <p className="text-sm text-slate-700">
              All 9 campus zones used by VisionProfilerAgent and DetectiveMatcherAgent. Select any zone to filter the Case Board.
            </p>
          </div>
          {selectedZone ? (
            <button
              type="button"
              onClick={() => onFilterByZone('')}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Zone Filter ({formatCampusZone(selectedZone)})</span>
            </button>
          ) : null}
        </div>

        <div
          className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          aria-label="Spatial map of 9 campus zones and 5 safe-handoff desks"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">
              Interactive Campus Coordinate Grid (Normalized 0–100)
            </span>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                <span>Campus Zone</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>Safe-Handoff Desk</span>
              </span>
            </div>
          </div>

          <div className="relative h-72 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <div
              className="pointer-events-none absolute inset-0 opacity-40"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)',
                backgroundSize: '10% 20%',
              }}
              aria-hidden="true"
            />

            {desks.map((desk) => {
              const left = Math.max(6, Math.min(94, desk.x));
              const top = Math.max(10, Math.min(90, desk.y));
              return (
                <div
                  key={desk.id}
                  style={{ left: `${left}%`, top: `${top}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  title={`${desk.name} (${desk.building}, ${desk.room})`}
                >
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50/95 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 shadow-sm">
                    <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-700" aria-hidden="true" />
                    <span className="hidden md:inline">{desk.name.replace(' Desk', '')}</span>
                  </span>
                </div>
              );
            })}

            {zones.map((zone) => {
              const stats = countsByZone.get(zone.id) ?? {
                active: 0,
                lost: 0,
                found: 0,
                recovered: 0,
              };
              const isSelected = selectedZone === zone.id;
              const left = Math.max(8, Math.min(92, zone.x));
              const top = Math.max(12, Math.min(88, zone.y));
              return (
                <button
                  key={zone.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onFilterByZone(zone.id)}
                  style={{ left: `${left}%`, top: `${top}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                    isSelected
                      ? 'z-20 border-indigo-700 bg-indigo-700 text-white'
                      : 'z-10 border-slate-300 bg-white text-slate-900 hover:border-indigo-400 hover:bg-indigo-50'
                  }`}
                >
                  <MapPin
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isSelected ? 'text-white' : 'text-indigo-700'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{zone.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[11px] font-bold tabular-nums ${
                      isSelected
                        ? 'bg-indigo-900 text-white'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {stats.active}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {zones.map((zone) => {
            const stats = countsByZone.get(zone.id) ?? {
              active: 0,
              lost: 0,
              found: 0,
              recovered: 0,
            };
            const isSelected = selectedZone === zone.id;
            return (
              <article
                key={zone.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition-colors ${
                  isSelected ? 'border-indigo-600 ring-1 ring-indigo-600' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
                      <h3 className="text-base font-bold text-slate-900">{zone.name}</h3>
                    </div>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold tabular-nums text-indigo-900">
                      {stats.active} active
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-slate-700">{zone.description}</p>

                  <div className="mt-3 flex flex-wrap gap-2 text-xs tabular-nums text-slate-700">
                    <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-900">
                      {stats.lost} Lost
                    </span>
                    <span className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 font-medium text-teal-900">
                      {stats.found} Found
                    </span>
                    {stats.recovered > 0 ? (
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-900">
                        {stats.recovered} Recovered
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onFilterByZone(isSelected ? '' : zone.id)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'bg-indigo-700 text-white hover:bg-indigo-800'
                        : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isSelected ? 'Showing Zone on Case Board' : `Filter Cases in ${zone.name}`}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="handoff-desks-heading">
        <div>
          <h2 id="handoff-desks-heading" className="text-lg font-bold text-slate-900">
            Staffed Campus Safe-Handoff Desks ({desks.length})
          </h2>
          <p className="text-sm text-slate-700">
            Once ownership verification passes, RecoveryCoordinatorAgent assigns the nearest staffed desk and issues a 6-digit pickup PIN.
          </p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {desks.map((desk) => (
            <article
              key={desk.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <h3 className="text-base font-bold text-slate-900">{desk.name}</h3>
                </div>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {formatCampusZone(desk.zone)}
                </span>
              </div>

              <dl className="mt-3 space-y-1.5 text-xs text-slate-700">
                <div className="flex items-start gap-2">
                  <dt className="sr-only">Building and Room</dt>
                  <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                  <dd>
                    <span className="font-semibold text-slate-900">{desk.building}</span>
                    <span> · {desk.room}</span>
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="sr-only">Staffed Hours</dt>
                  <Clock className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                  <dd>{desk.hours}</dd>
                </div>
                {typeof desk.walk_minutes === 'number' ? (
                  <div className="flex items-center gap-2">
                    <dt className="sr-only">Walk Estimate</dt>
                    <Navigation className="h-3.5 w-3.5 shrink-0 text-indigo-700" aria-hidden="true" />
                    <dd className="tabular-nums">{desk.walk_minutes} min walk</dd>
                  </div>
                ) : null}
              </dl>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
