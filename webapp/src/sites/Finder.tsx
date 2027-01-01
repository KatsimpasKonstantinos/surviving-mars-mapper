import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { Link, useLocation } from 'react-router';
import {
  ModuleRegistry,
  ClientSideRowModelModule,
  TextFilterModule,
  NumberFilterModule,
  CustomFilterModule,
  QuickFilterModule,
  RowApiModule,
  RowStyleModule,
  ClientSideRowModelApiModule,
  RenderApiModule,
  TooltipModule,
  LocaleModule,
  ValidationModule,
  themeAlpine,
  type ColDef,
  type ColGroupDef,
  type GridApi,
  type ICellRendererParams,
  type INumberFilterParams,
  type ITextFilterParams,
  type RowClickedEvent,
} from 'ag-grid-community';
import type { coordinateString, MapData, MapDataEntry } from '../types';
import { getBreakthroughImageSrc } from '../helper/BreakthroughPreview';
import { useTranslate, type Translate } from '../i18n';
import { deGrid } from '../i18n/de';
import { breakthroughUrl, mapUrl } from '../helper/urls';
import ValueSetFilter from '../components/finder/ValueSetFilter';
import BreakthroughFilter from '../components/finder/BreakthroughFilter';
import GroupHeader from '../components/finder/GroupHeader';
import {
  breakthroughDoesFilterPass,
  breakthroughGoal,
  keepOffered,
  type BreakthroughFilterModel,
  type BreakthroughGoal,
} from '../components/finder/breakthroughFilterLogic';
import {
  valueSetDoesFilterPass,
  type ValueSetFilterParams,
  type ValueSetOption,
} from '../components/finder/valueSetFilterLogic';
import MapPreviewTooltip from '../components/finder/MapPreviewTooltip';
import BreakthroughTooltip from '../components/BreakthroughTooltip';
import ScoreWeights from '../components/finder/ScoreWeights';
import CompareToggle from '../components/CompareToggle';
import Meter from '../components/Meter';
import ScoreBar from '../components/ScoreBar';
import { firstBreakthroughs, prepareFirstBreakthroughs, usePool } from '../data/dlc';
import { pickPath, setPathSearchSites, usePathSearchStatus } from '../data/breakthroughPaths';
import { scoreSites, useWeights, type SiteScores } from '../data/score';
import {
  MAX_BARS,
  RESOURCES,
  sumBars,
  TERRAIN_ORDER,
  THREATS,
  type BarAttribute,
} from '../data/attributes';
import type { FinderSession } from '../data/finderSession';
import { INTERACTIVE } from '../components/Tooltip';
import './Finder.css';

// Only the grid features this page uses. The validation module only adds
// developer warnings (e.g. a missing module), so it stays out of production.
ModuleRegistry.registerModules([
  ClientSideRowModelModule,
  TextFilterModule,
  NumberFilterModule,
  CustomFilterModule,
  QuickFilterModule,
  RowApiModule,
  RowStyleModule,
  ClientSideRowModelApiModule,
  RenderApiModule,
  TooltipModule,
  LocaleModule,
  ...(import.meta.env.DEV ? [ValidationModule] : []),
]);

// Theming API: the grid reads the site's design tokens directly, so light/dark
// mode switches with the rest of the page and no theme stylesheet is needed.
const gridTheme = themeAlpine.withParams({
  // Inherit the page's color-scheme so the light-dark() tokens resolve to the active theme.
  browserColorScheme: 'inherit',
  backgroundColor: 'var(--surface-solid)',
  foregroundColor: 'var(--color-text)',
  headerBackgroundColor: 'var(--surface-solid)',
  headerTextColor: 'var(--color-text-secondary)',
  headerFontFamily: 'var(--font-subheading)',
  headerFontSize: 16,
  oddRowBackgroundColor: 'var(--hover)',
  rowHoverColor: 'color-mix(in srgb, var(--color-secondary) 12%, transparent)',
  selectedRowBackgroundColor: 'color-mix(in srgb, var(--color-secondary) 22%, transparent)',
  borderColor: 'var(--border)',
  rowBorder: { color: 'var(--border)' },
  accentColor: 'var(--color-secondary)',
  wrapperBorderRadius: 12,
  columnBorder: false,
  headerColumnResizeHandleColor: 'transparent',
});

interface FinderProps {
  coordString: coordinateString | null;
  setCoordString: (val: coordinateString | null) => void;
  mapData: MapData;
  session: FinderSession;
  onSessionChange: (session: FinderSession) => void;
}

interface FinderRowData extends MapDataEntry {
  Coordinate: coordinateString;
}

type Def = ColDef<FinderRowData>;

const BREAKTHROUGH_COLUMN = 'Breakthroughs';
const QUICK_FILTER_DELAY = 150;

const breakthroughOptions = (offered: ReadonlySet<string>, t: Translate): ValueSetOption[] =>
  [...offered]
    .map((id) => ({
      value: id,
      label: t.tech(id),
      icon: getBreakthroughImageSrc(id),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, t.lang));

/** Number filter with a single condition and a sensible default comparison. */
const numberFilter = (
  defaultOption: 'lessThanOrEqual' | 'greaterThanOrEqual' | 'inRange',
): Partial<Def> => ({
  filter: 'agNumberColumnFilter',
  filterParams: {
    filterOptions: ['lessThanOrEqual', 'greaterThanOrEqual', 'inRange', 'equals'],
    defaultOption,
    maxNumConditions: 1,
    buttons: ['reset'],
  } satisfies INumberFilterParams,
});

const setFilter = (params: ValueSetFilterParams): Partial<Def> => ({
  filter: { component: ValueSetFilter, doesFilterPass: valueSetDoesFilterPass },
  filterParams: params,
});

/** One column group per kind: the total while collapsed, each attribute when opened */
const barColumns = (
  t: Translate,
  group: 'Threats' | 'Resources',
  attributes: readonly BarAttribute[],
  totalFilter: 'lessThanOrEqual' | 'greaterThanOrEqual',
): ColGroupDef<FinderRowData> => ({
  headerName: t(group),
  children: [
    {
      colId: `${group}Total`,
      headerName: t('Total'),
      headerTooltip: t(
        group === 'Threats'
          ? 'Sum of all threat bars ({range})'
          : 'Sum of all resource bars ({range})',
        { range: `${attributes.length}–${attributes.length * MAX_BARS}` },
      ),
      columnGroupShow: 'closed',
      minWidth: t.lang === 'de' ? 132 : 110,
      ...numberFilter(totalFilter),
      valueGetter: (params) => (params.data ? sumBars(params.data, attributes) : 0),
    },
    ...attributes.map((a): Def => ({
      field: a.bars,
      headerName: t(a.label),
      columnGroupShow: 'open',
      minWidth: 130,
      ...setFilter({
        options: Array.from({ length: MAX_BARS }, (_, i) => ({
          value: i + 1,
          content: <Meter value={i + 1} label={a.label} compact />,
        })),
      }),
    })),
  ],
});

const distinct = (rows: FinderRowData[], key: 'SiteName' | 'MapTemplateID') =>
  [...new Set(rows.map((r) => r[key]))].sort((a, b) => a.localeCompare(b));

const sameGoal = (a: BreakthroughGoal | null, b: BreakthroughGoal | null) =>
  a?.maxChoices === b?.maxChoices && a?.techs.join() === b?.techs.join();

function Finder({ coordString, setCoordString, mapData, session, onSessionChange }: FinderProps) {
  const t = useTranslate();
  const gridRef = useRef<AgGridReact<FinderRowData>>(null);
  const [quickFilter, setQuickFilter] = useState(session.quickFilter);
  const [appliedQuickFilter, setAppliedQuickFilter] = useState(session.quickFilter);
  const [displayedCount, setDisplayedCount] = useState<number | null>(null);
  // Some links (e.g. on the map's match layer) open the preferences right away
  const { state } = useLocation();
  const [showWeights, setShowWeights] = useState(Boolean(state?.openPreferences));
  const weights = useWeights();
  const pool = usePool();
  const pathSearch = usePathSearchStatus();

  // The grid reads these through refs, so a change only refreshes the affected column
  // instead of rebuilding 50,901 rows.
  const scores = scoreSites(mapData, weights);
  const scoresRef = useRef<SiteScores | null>(scores);
  const goalRef = useRef<BreakthroughGoal | null>(null);
  const selectedRef = useRef(coordString);

  // Only the rows of the last and of the new selected site look different
  useEffect(() => {
    const last = selectedRef.current;
    selectedRef.current = coordString;
    const api = gridRef.current?.api;
    if (!api || last === coordString) return;
    const rowNodes = [last, coordString].flatMap((site) => (site && api.getRowNode(site)) || []);
    api.redrawRows({ rowNodes });
  }, [coordString]);

  useEffect(() => {
    const api = gridRef.current?.api;
    if (scoresRef.current === scores || !api) return;
    scoresRef.current = scores;
    api.refreshCells({ columns: ['Score'], force: true });
    api.onSortChanged();
    if (api.getColumnFilterModel('Score')) api.onFilterChanged();
  }, [scores]);

  // The breakthrough path search runs in a worker: re-filter whenever a result arrives.
  useEffect(() => {
    if (pathSearch.version > 0) gridRef.current?.api?.onFilterChanged();
  }, [pathSearch.version]);

  // Typing in the search box filters 50,901 rows: wait for a short pause.
  useEffect(() => {
    const id = window.setTimeout(() => setAppliedQuickFilter(quickFilter), QUICK_FILTER_DELAY);
    return () => window.clearTimeout(id);
  }, [quickFilter]);

  const rowData = useMemo<FinderRowData[]>(
    () =>
      Object.entries(mapData).map(([coord, data]) => ({
        ...data,
        Coordinate: coord as coordinateString,
      })),
    [mapData],
  );

  useEffect(
    () =>
      prepareFirstBreakthroughs(
        rowData.map((r) => r.xxhashShuffleBreakThroughTech),
        pool,
      ),
    [rowData, pool],
  );

  /** Remember the filters and hand the matching sites to the map */
  const syncSession = (api: GridApi<FinderRowData>) => {
    let matches: Set<string> | null = null;
    if (api.isAnyFilterPresent()) {
      matches = new Set();
      api.forEachNodeAfterFilter((node) => {
        if (node.data) matches!.add(node.data.Coordinate);
      });
    }
    onSessionChange({
      filterModel: api.getFilterModel(),
      quickFilter: appliedQuickFilter,
      matches,
    });
  };

  const columnDefs = useMemo<(Def | ColGroupDef<FinderRowData>)[]>(() => {
    const topographies = new Set(rowData.map((r) => r.Topography));
    return [
      {
        field: 'Coordinate',
        headerName: t('Coordinate'),
        pinned: 'left',
        flex: 0,
        width: 176,
        filter: 'agTextColumnFilter',
        filterParams: {
          filterOptions: ['contains', 'startsWith', 'equals'],
          maxNumConditions: 1,
          buttons: ['reset'],
        } satisfies ITextFilterParams,
        cellRenderer: (params: ICellRendererParams<FinderRowData>) => (
          <div className="coordinate-cell">
            <span>{params.value}</span>
            <Link to={mapUrl(params.value)} className="chip" title={t('Show on map')}>
              {t('Map')}
            </Link>
            <CompareToggle site={params.value ?? null} />
          </div>
        ),
      },
      {
        colId: 'Score',
        headerName: t('Match'),
        headerTooltip: t(
          'How well the site fits your preferences (0–100). Click "Match preferences" to adjust.',
        ),
        width: 120,
        flex: 0,
        sort: 'desc',
        valueGetter: (params) => (params.data ? scoresRef.current?.(params.data.Coordinate) : null),
        filter: 'agNumberColumnFilter',
        filterParams: {
          filterOptions: ['greaterThanOrEqual', 'lessThanOrEqual', 'inRange'],
          maxNumConditions: 1,
          buttons: ['reset'],
        } satisfies INumberFilterParams,
        cellRenderer: (params: ICellRendererParams<FinderRowData, number>) => (
          <ScoreBar value={params.value ?? undefined} />
        ),
      },
      {
        field: 'SiteName',
        headerName: t('Site Name'),
        valueFormatter: (params) => t.data(params.value ?? ''),
        getQuickFilterText: (params) => t.data(params.value ?? ''),
        flex: 1.4,
        minWidth: 120,
        ...setFilter({
          searchable: true,
          options: distinct(rowData, 'SiteName').map((name) => ({
            value: name,
            label: name ? t.data(name) : t('(unnamed)'),
          })),
        }),
      },
      {
        field: 'Difficulty',
        headerName: t('Challenge'),
        minWidth: t.lang === 'de' ? 160 : 130,
        ...numberFilter('lessThanOrEqual'),
      },
      {
        headerName: t('Environment'),
        children: [
          {
            field: 'Topography',
            headerName: t('Topography'),
            valueFormatter: (params) => t.data(params.value ?? ''),
            getQuickFilterText: (params) => t.data(params.value ?? ''),
            minWidth: 140,
            ...setFilter({
              options: TERRAIN_ORDER.filter((terrain) => topographies.has(terrain)).map(
                (terrain) => ({
                  value: terrain,
                  label: t(terrain),
                }),
              ),
            }),
          },
          {
            field: 'Temperature',
            headerName: t('Temp (°C)'),
            columnGroupShow: 'open',
            minWidth: 120,
            ...numberFilter('greaterThanOrEqual'),
          },
          {
            field: 'Altitude',
            headerName: t('Altitude (m)'),
            columnGroupShow: 'open',
            minWidth: 110,
            ...numberFilter('inRange'),
          },
        ],
      },
      barColumns(t, 'Threats', THREATS, 'lessThanOrEqual'),
      barColumns(t, 'Resources', RESOURCES, 'greaterThanOrEqual'),
      {
        colId: BREAKTHROUGH_COLUMN,
        valueGetter: (params) =>
          params.data ? firstBreakthroughs(params.data.xxhashShuffleBreakThroughTech, pool) : [],
        cellDataType: false,
        headerName: t('Breakthroughs'),
        headerTooltip: t(
          'The first choice offered. Filter for breakthroughs to see the pick path that gets them all.',
        ),
        // For a path of five picks
        minWidth: 240,
        sortable: false,
        filter: { component: BreakthroughFilter, doesFilterPass: breakthroughDoesFilterPass },
        filterParams: {
          options: breakthroughOptions(pool.offered, t),
        } satisfies ValueSetFilterParams,
        getQuickFilterText: (params) => params.value?.map(t.tech).join(' ') ?? '',
        cellRenderer: (params: ICellRendererParams<FinderRowData, string[]>) => {
          const data = params.data;
          if (!data) return null;
          // With a breakthrough filter: the picks that get all selected; otherwise the first choice
          const goal = goalRef.current;
          const path =
            goal &&
            pickPath(
              data.Coordinate,
              data.xxhashShuffleBreakThroughTech,
              goal.techs,
              goal.maxChoices,
            );
          const techs = path ?? params.value ?? [];
          return (
            <div className={`breakthrough-cell${path ? ' is-path' : ''}`}>
              {techs.map((tech, i) => (
                <Fragment key={tech}>
                  {path && i > 0 && (
                    <span className="path-arrow" aria-hidden="true">
                      ›
                    </span>
                  )}
                  <BreakthroughTooltip id={tech} showWithoutDescription>
                    <img
                      src={getBreakthroughImageSrc(tech)}
                      alt={
                        path
                          ? t('Pick {n}: {name}', { n: i + 1, name: t.tech(tech) })
                          : t.tech(tech)
                      }
                      className={path && !goal.techs.includes(tech) ? 'filler' : undefined}
                      loading="lazy"
                    />
                  </BreakthroughTooltip>
                </Fragment>
              ))}
              <Link
                to={breakthroughUrl(data.Coordinate, pool, path ?? [])}
                className="chip"
                title={t(
                  path
                    ? 'Open this pick path on the Breakthrough page'
                    : 'Open the breakthrough tree',
                )}
              >
                {t(path ? 'Path' : 'Tree')}
              </Link>
            </div>
          );
        },
      },
      {
        field: 'MapTemplateID',
        headerName: t('Map ID'),
        minWidth: 190,
        tooltip: true,
        tooltipComponent: MapPreviewTooltip,
        ...setFilter({
          searchable: true,
          options: distinct(rowData, 'MapTemplateID').map((id) => ({ value: id })),
        }),
      },
    ];
  }, [rowData, pool, t]);

  /** The filters to start with; breakthroughs the current DLCs do not offer are dropped */
  const initialFilterModel = () => {
    const model = session.filterModel;
    const breakthroughs = model?.[BREAKTHROUGH_COLUMN];
    if (!breakthroughs) return model;
    return {
      ...model,
      [BREAKTHROUGH_COLUMN]: keepOffered(breakthroughs as BreakthroughFilterModel, pool.offered),
    };
  };

  const handleRowClicked = (event: RowClickedEvent<FinderRowData>) => {
    // The grid sees the click before React can stop it: links and buttons in a row
    // (map, compare, path) do their own thing and do not select the row's site
    if ((event.event?.target as Element | null)?.closest(INTERACTIVE)) return;
    if (event.data?.Coordinate) setCoordString(event.data.Coordinate);
  };

  const handleFilterChanged = (api: GridApi<FinderRowData>) => {
    syncSession(api);
    // Breakthrough cells show the pick path for the filter's goal
    const goal = breakthroughGoal(api.getColumnFilterModel(BREAKTHROUGH_COLUMN));
    if (!sameGoal(goal, goalRef.current)) {
      goalRef.current = goal;
      api.refreshCells({ columns: [BREAKTHROUGH_COLUMN], force: true });
    }
  };

  const resetFilters = () => {
    setQuickFilter('');
    gridRef.current?.api?.setFilterModel(null);
  };

  const mapLink = (layer: string) => mapUrl(coordString, layer);
  /** The search counts as a filter, too */
  const isFiltered = session.matches !== null;

  return (
    <div className="Finder">
      <h1 className="visually-hidden">{t('Landing site finder')}</h1>
      <div className="finder-toolbar">
        <input
          type="search"
          className="finder-input"
          placeholder={t('Search all columns…')}
          aria-label={t('Search all columns')}
          value={quickFilter}
          onChange={(e) => setQuickFilter(e.target.value)}
        />
        <button
          type="button"
          className="btn"
          aria-expanded={showWeights}
          onClick={() => setShowWeights((v) => !v)}
        >
          {t('Match preferences')}
        </button>
        {isFiltered ? (
          <>
            <button type="button" className="btn" onClick={resetFilters}>
              {t('Reset filters')}
            </button>
            <Link className="btn" to={mapLink('Finder')}>
              {t('Show results on map')}
            </Link>
          </>
        ) : (
          <>
            <span className="finder-hint">
              {t(
                'Use the filter icon in a column header. Click Threats or Resources to see each one.',
              )}
            </span>
            <span className="finder-hint for-phones">
              {t('Swipe the table for threats, resources and more')}
            </span>
          </>
        )}
        <span className="finder-count" aria-live="polite">
          {pathSearch.running && (
            <>
              {t('Searching breakthrough paths… {n}%', {
                n: Math.round(pathSearch.progress * 100),
              })}{' '}
              ·{' '}
            </>
          )}
          {displayedCount !== null && (
            <>
              {t('{n} of {total} sites', {
                n: t.number(displayedCount),
                total: t.number(rowData.length),
              })}
            </>
          )}
          {coordString && (
            <>
              {' '}
              · {t('selected')} <strong>{coordString}</strong>
            </>
          )}
        </span>
      </div>
      {showWeights && <ScoreWeights mapLink={mapLink('Score')} />}
      {!scores && !showWeights && (
        <p className="finder-note">
          {t('All match preferences are set to ignore, so the Match column is empty.')}
        </p>
      )}
      <div className="container">
        {/* DLCs and language change values and filter options of every row: start a new grid */}
        <AgGridReact
          key={`${pool.key} ${t.lang}`}
          ref={gridRef}
          theme={gridTheme}
          localeText={t.lang === 'de' ? deGrid : undefined}
          enableFilterHandlers
          rowData={rowData}
          columnDefs={columnDefs}
          getRowId={(params) => params.data.Coordinate}
          rowClassRules={{
            'is-selected': ({ data }) => data?.Coordinate === selectedRef.current,
          }}
          quickFilterText={appliedQuickFilter}
          cacheQuickFilter
          tooltipShowDelay={150}
          tooltipHideDelay={30000}
          onGridReady={(e) => {
            setPathSearchSites(rowData.map((r) => [r.Coordinate, r.xxhashShuffleBreakThroughTech]));
            const model = initialFilterModel();
            if (model) e.api.setFilterModel(model);
          }}
          onFilterChanged={(e) => handleFilterChanged(e.api)}
          onModelUpdated={(e) => setDisplayedCount(e.api.getDisplayedRowCount() ?? null)}
          onRowClicked={handleRowClicked}
          defaultColGroupDef={{ headerGroupComponent: GroupHeader }}
          defaultColDef={{
            resizable: true,
            sortable: true,
            filter: true,
            flex: 1,
            minWidth: 90,
          }}
        />
      </div>
    </div>
  );
}

export default Finder;
