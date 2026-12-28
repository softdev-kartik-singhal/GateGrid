import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  MapPin,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  Search,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { api, categories, date, time, type Listing, type EventInfo } from './api';
import { Wave, Poster } from './Art';
function Spotlight({ events }: { events: EventInfo[] }) {
  const [index, set] = useState(0);
  const event = events[index % events.length];
  if (!event) return null;
  return (
    <section className="hero">
      <Wave />
      <div className="feature">
        <span className="eyebrow">
          <Sparkles size={15} /> Featured event {event.sample ? ' · Demo' : ''}
        </span>
        <h1>{event.name}</h1>
        <div className="meta">
          <span>
            <CalendarDays />
            {date(event.opensAt)} · {time(event.opensAt)}
          </span>
          <span>
            <MapPin />
            {event.venue}
          </span>
        </div>
        <Link className="btn white" to={'/events/' + event._id}>
          View event <ArrowRight />
        </Link>
      </div>
      {events.length > 1 && (
        <div className="slider">
          <span>
            {(index % events.length) + 1} / {events.length}
          </span>
          <button
            aria-label="Previous featured event"
            onClick={() => set((index + events.length - 1) % events.length)}
          >
            <ChevronLeft />
          </button>
          <button aria-label="Next featured event" onClick={() => set((index + 1) % events.length)}>
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
export function Discover() {
  const [search, setSearch] = useState(''),
    [q, setQ] = useState(''),
    [category, select] = useState(''),
    [page, go] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search);
      go(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const featured = useQuery({
    queryKey: ['events', 'featured'],
    queryFn: () => api<Listing>('events'),
  });
  const query = new URLSearchParams({ q, page: String(page), ...(category ? { category } : {}) });
  const list = useQuery({
    queryKey: ['events', !category && !q && page === 1 ? 'featured' : query.toString()],
    queryFn: () => api<Listing>('events?' + query),
  });
  const items = list.data?.items ?? [];
  return (
    <>
      <Spotlight events={featured.data?.items.slice(0, 4) ?? []} />
      <div className="sectionHead">
        <h2>Explore events</h2>
        <label className="search" data-tour="search">
          <Search size={19} />
          <input
            aria-label="Search events"
            type="search"
            placeholder="Search events or venues"
            maxLength={80}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="filters" data-tour="categories">
        {['', ...categories].map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            onClick={() => {
              select(c);
              go(1);
            }}
          >
            {c || 'All events'}
          </button>
        ))}
      </div>
      {list.isLoading ? (
        <p role="status">Loading events…</p>
      ) : list.isError ? (
        <button className="btn" onClick={() => list.refetch()}>
          Retry loading events
        </button>
      ) : !items.length ? (
        <p className="panel">No events found. Try a different search or category.</p>
      ) : null}
      <div className="cards">
        {items.map((e) => (
          <Link className="card" data-tour="listing" key={e._id} to={'/events/' + e._id}>
            <Poster event={e} />
            <div className="cardInfo">
              <small>
                {date(e.opensAt)} · {time(e.opensAt)}
              </small>
              <h3>
                {e.name}
                <ArrowUpRight size={19} />
              </h3>
              <span className="muted">
                <MapPin size={16} />
                {e.venue}
              </span>
              <footer>
                {e.category} {e.sample && ' · Demo'}
                <span>{e.remaining ? 'Free' : 'Waitlist'}</span>
              </footer>
            </div>
          </Link>
        ))}
      </div>
      <div className="flex gap-3">
        {page > 1 && (
          <button className="btn" onClick={() => go(page - 1)}>
            Previous
          </button>
        )}
        {list.data?.more && (
          <button className="btn" onClick={() => go(page + 1)}>
            Next
          </button>
        )}
      </div>
    </>
  );
}
