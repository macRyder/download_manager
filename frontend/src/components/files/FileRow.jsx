import { Link } from 'react-router';
import { EllipsisVertical, File, FileArchive, Folder, FolderInput, Lock, PackageOpen, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { folderLink, isArchive } from '@/lib/files';
import { formatBytes, formatDate, formatDateTime } from '@/lib/format';

export default function FileRow({ item, canExtract, isExtracting, onExtract, onRename, onMove, onDelete }) {
  const archive = !item.isDirectory && isArchive(item.name);
  const hasActions = !item.isProtected || (archive && canExtract);
  const Icon = item.isDirectory ? Folder : archive ? FileArchive : File;
  const content = (
    <>
      <Icon
        className={`size-5 shrink-0 ${item.isDirectory ? 'text-primary' : 'text-muted-foreground'}`}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 wrap-anywhere">
        {item.name}
        <span className="block text-sm text-muted-foreground sm:hidden">
          {[formatBytes(item.size), formatDate(item.modifiedAt)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="hidden w-24 text-right text-sm text-muted-foreground tabular-nums sm:block">
        {formatBytes(item.size)}
      </span>
      <time
        className="hidden w-28 text-right text-sm text-muted-foreground sm:block"
        dateTime={item.modifiedAt ? new Date(item.modifiedAt).toISOString() : undefined}
        title={formatDateTime(item.modifiedAt)}
      >
        {formatDate(item.modifiedAt)}
      </time>
    </>
  );
  const main = 'flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-4';
  return (
    <li className="flex items-center border-b border-border pr-2 transition-colors duration-150 last:border-b-0 has-[a:hover]:bg-muted">
      {item.isDirectory ? (
        <Link to={folderLink(item.path)} className={`${main} focus-visible:-outline-offset-2`}>{content}</Link>
      ) : (
        <div className={main}>{content}</div>
      )}
      {!hasActions && (
        <span className="ml-1 flex size-11 shrink-0 items-center justify-center text-muted-foreground" title="Protected: another app uses this">
          <Lock className="size-4" aria-hidden="true" />
          <span className="sr-only">Protected: another app uses this</span>
        </span>
      )}
      {hasActions && <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon" className="ml-1 shrink-0" aria-label={`Actions for ${item.name}`} title="Actions">
            <EllipsisVertical aria-hidden="true" />
          </Button>
        </MenuTrigger>
        <MenuContent>
          {archive && canExtract && (
            <MenuItem disabled={isExtracting} onSelect={() => onExtract(item)}>
              <PackageOpen aria-hidden="true" />{isExtracting ? 'Extracting…' : 'Extract here'}
            </MenuItem>
          )}
          {!item.isProtected && (
            <>
              <MenuItem opensDialog onSelect={() => onRename(item)}><Pencil aria-hidden="true" />Rename</MenuItem>
              <MenuItem opensDialog onSelect={() => onMove(item)}><FolderInput aria-hidden="true" />Move</MenuItem>
              <MenuItem opensDialog onSelect={() => onDelete(item)} className="text-destructive [&_svg]:text-destructive">
                <Trash2 aria-hidden="true" />Delete
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>}
    </li>
  );
}
