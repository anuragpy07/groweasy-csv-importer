import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UploadDropzone } from '@/components/importer/upload-dropzone';

function makeFile(name = 'leads.csv'): File {
  return new File(['a,b\n1,2'], name, { type: 'text/csv' });
}

describe('UploadDropzone', () => {
  it('calls onFileSelected when a file is chosen via the hidden input', () => {
    const onFileSelected = vi.fn();
    render(<UploadDropzone onFileSelected={onFileSelected} />);

    const input = screen.getByTestId('csv-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeFile()] } });

    expect(onFileSelected).toHaveBeenCalledTimes(1);
    expect(onFileSelected).toHaveBeenCalledWith(expect.objectContaining({ name: 'leads.csv' }));
  });

  it('calls onFileSelected when a file is dropped', () => {
    const onFileSelected = vi.fn();
    render(<UploadDropzone onFileSelected={onFileSelected} />);

    const dropzone = screen.getByRole('button', { name: /upload a csv file/i });
    const file = makeFile('dropped.csv');

    fireEvent.dragEnter(dropzone, { dataTransfer: { files: [file] } });
    fireEvent.drop(dropzone, { dataTransfer: { files: [file] } });

    expect(onFileSelected).toHaveBeenCalledTimes(1);
    expect(onFileSelected).toHaveBeenCalledWith(expect.objectContaining({ name: 'dropped.csv' }));
  });

  it('does not respond to interaction while disabled', () => {
    const onFileSelected = vi.fn();
    render(<UploadDropzone onFileSelected={onFileSelected} disabled />);

    const dropzone = screen.getByRole('button', { name: /upload a csv file/i });
    fireEvent.drop(dropzone, { dataTransfer: { files: [makeFile()] } });

    expect(onFileSelected).not.toHaveBeenCalled();
  });

  it('opens the file picker on Enter for keyboard users', () => {
    const onFileSelected = vi.fn();
    render(<UploadDropzone onFileSelected={onFileSelected} />);

    const dropzone = screen.getByRole('button', { name: /upload a csv file/i });
    const input = screen.getByTestId('csv-file-input') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click');

    fireEvent.keyDown(dropzone, { key: 'Enter' });

    expect(clickSpy).toHaveBeenCalled();
  });
});
