import React, {useState} from 'react';
import {ArrowLeft, Check} from 'lucide-react';
import {CreateCommitmentInput, getTodayIsoDate} from '../hooks/useCommitments';
import {validateRequiredDueDate} from '../utils/dateValidation';
import {
  AppRoute,
  CommitmentCategory,
  CommitmentDirection,
  CommitmentPriority,
} from '../types/commitment';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {SectionHeader} from '../components/ui/SectionHeader';

interface CreateCommitmentPageProps {
  defaultDirection?: CommitmentDirection;
  returnRoute?: AppRoute;
  onCreate: (input: CreateCommitmentInput) => void;
  onNavigate: (route: AppRoute) => void;
}

const CATEGORIES: CommitmentCategory[] = [
  'Work',
  'Personal',
  'Family',
  'Home',
  'Finance',
  'Community',
];

const PRIORITIES: {id: CommitmentPriority; label: string}[] = [
  {id: 'low', label: 'Low'},
  {id: 'normal', label: 'Normal'},
  {id: 'high', label: 'High'},
];

export const CreateCommitmentPage: React.FC<CreateCommitmentPageProps> = ({
  defaultDirection = 'promised',
  returnRoute = 'dashboard',
  onCreate,
  onNavigate,
}) => {
  const [direction, setDirection] = useState<CommitmentDirection>(defaultDirection);
  const [title, setTitle] = useState('');
  const [personName, setPersonName] = useState('');
  const [personContext, setPersonContext] = useState('');
  const [dueDate, setDueDate] = useState(getTodayIsoDate());
  const [category, setCategory] = useState<CommitmentCategory>('Work');
  const [priority, setPriority] = useState<CommitmentPriority>('normal');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !personName.trim()) {
      setError('Please enter both what was committed and the person involved.');
      return;
    }

    const dueCheck = validateRequiredDueDate(dueDate);
    if (!dueCheck.valid) {
      setError(dueCheck.error);
      return;
    }

    try {
      onCreate({
        title,
        direction,
        personName,
        personContext,
        dueDate: dueCheck.date,
        category,
        priority,
        notes,
      });
      onNavigate(returnRoute);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save commitment.');
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => onNavigate(returnRoute)}>
          <ArrowLeft className="h-4 w-4" />
          <span>Back</span>
        </Button>
      </div>

      <SectionHeader
        title="New Commitment"
        subtitle="Record a promise you made or something you are waiting on from someone else."
      />

      <Card>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              Direction
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDirection('promised')}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  direction === 'promised'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                I Promised
              </button>
              <button
                type="button"
                onClick={() => setDirection('waiting_on')}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  direction === 'waiting_on'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Waiting On
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="commitment-title"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              What is the commitment?
            </label>
            <input
              id="commitment-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder={
                direction === 'promised'
                  ? 'e.g., Send finalized slide deck'
                  : 'e.g., Receive signed lease agreement'
              }
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="person-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {direction === 'promised' ? 'Promised to' : 'Waiting on'}
              </label>
              <input
                id="person-name"
                type="text"
                value={personName}
                onChange={(e) => {
                  setPersonName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Person or organization"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="person-context"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Role or relationship (optional)
              </label>
              <input
                id="person-context"
                type="text"
                value={personContext}
                onChange={(e) => setPersonContext(e.target.value)}
                placeholder="e.g., Client, Neighbor, Manager"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="due-date"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Due date
              </label>
              <input
                id="due-date"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (error) setError('');
                }}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="category"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Category
              </label>
              <select
                id="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CommitmentCategory)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="priority"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Priority
              </label>
              <select
                id="priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as CommitmentPriority)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="notes"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Notes (optional)
            </label>
            <textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Where was this agreed? Any helpful links or context?"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => onNavigate(returnRoute)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              <Check className="h-4 w-4" />
              <span>Save Commitment</span>
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};
