import React, { useEffect, useRef } from 'react';
import suneditor, { plugins } from 'suneditor';
import 'suneditor/css/editor';
import 'suneditor/css/contents';

export interface SunEditorWrapperProps {
  defaultValue?: string;
  setContents?: string;
  placeholder?: string;
  width?: string;
  height?: string;
  setOptions?: Record<string, any>;
  onChange?: (content: string) => void;
  onImageUploadBefore?: (files: File[], info: any, uploadHandler: Function) => boolean | undefined | void;
  onClick?: (e: MouseEvent) => void;
  onKeyUp?: (e: KeyboardEvent) => void;
  onMouseUp?: (e: MouseEvent) => void;
  getSunEditorInstance?: (instance: any) => void;
}

const normalizeButtonList = (buttonList?: any[]) => {
  if (!buttonList || !Array.isArray(buttonList)) return buttonList;
  return buttonList.map(group => {
    if (!Array.isArray(group)) return group;
    return group.map(btn => {
      if (typeof btn !== 'string') return btn;
      if (btn === 'formatBlock') return 'blockStyle';
      if (btn === 'hiliteColor') return 'backgroundColor';
      if (btn === 'horizontalRule') return 'hr';
      return btn;
    });
  });
};

const normalizeOptions = (rawOptions: Record<string, any> = {}) => {
  const options = { ...rawOptions };
  if (options.buttonList) {
    options.buttonList = normalizeButtonList(options.buttonList);
  }
  // Video configuration migration to v3
  if (options.videoFileInput !== undefined || options.youtubeQuery !== undefined) {
    options.video = {
      ...options.video,
      createFileInput: options.videoFileInput !== undefined ? options.videoFileInput : options.video?.createFileInput,
      query_youtube: options.youtubeQuery !== undefined ? options.youtubeQuery : options.video?.query_youtube,
    };
    delete options.videoFileInput;
    delete options.youtubeQuery;
  }
  // Image configuration migration to v3
  if (options.imageUrlInput !== undefined || options.imageFileInput !== undefined) {
    options.image = {
      ...options.image,
      createFileInput: options.imageFileInput !== undefined ? options.imageFileInput : options.image?.createFileInput,
      createUrlInput: options.imageUrlInput !== undefined ? options.imageUrlInput : options.image?.createUrlInput,
    };
    delete options.imageUrlInput;
    delete options.imageFileInput;
  }
  return options;
};

export const SunEditorWrapper: React.FC<SunEditorWrapperProps> = ({
  defaultValue,
  setContents,
  placeholder,
  width = '100%',
  height = 'auto',
  setOptions = {},
  onChange,
  onImageUploadBefore,
  onClick,
  onKeyUp,
  onMouseUp,
  getSunEditorInstance,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorInstanceRef = useRef<any>(null);
  const savedRangeRef = useRef<Range | null>(null);

  // Keep callback refs fresh without re-initializing editor
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onImageUploadBeforeRef = useRef(onImageUploadBefore);
  onImageUploadBeforeRef.current = onImageUploadBefore;

  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  const onKeyUpRef = useRef(onKeyUp);
  onKeyUpRef.current = onKeyUp;

  const onMouseUpRef = useRef(onMouseUp);
  onMouseUpRef.current = onMouseUp;

  const getSunEditorInstanceRef = useRef(getSunEditorInstance);
  getSunEditorInstanceRef.current = getSunEditorInstance;

  useEffect(() => {
    if (!textareaRef.current) return;

    // Teardown previous instance if any
    if (editorInstanceRef.current) {
      try {
        editorInstanceRef.current.destroy();
      } catch (e) {}
      editorInstanceRef.current = null;
    }

    const normalizedOpts = normalizeOptions(setOptions);
    const initialContent = defaultValue ?? setContents ?? '';

    // Exclude gallery plugins because no server gallery backend is provided
    const { videoGallery: _vg, imageGallery: _ig, fileGallery: _fg, audioGallery: _ag, ...editorPlugins } = plugins as any;

    // Helper untuk menangkap dan menyimpan posisi kursor / range pengguna di dalam editor wysiwyg
    const saveCurrentRange = (inst?: any) => {
      const ed = inst || editorInstanceRef.current;
      if (!ed || !ed.$?.frameContext) return;
      try {
        const wysiwyg = ed.$.frameContext.get('wysiwyg');
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && wysiwyg) {
          const range = sel.getRangeAt(0);
          if (wysiwyg.contains(range.commonAncestorContainer)) {
            savedRangeRef.current = range.cloneRange();
          }
        }
      } catch (e) {}
    };

    const editor = suneditor.create(textareaRef.current, {
      plugins: editorPlugins,
      value: initialContent,
      placeholder: placeholder || normalizedOpts.placeholder,
      width: width || normalizedOpts.width || '100%',
      height: height || normalizedOpts.height || 'auto',
      minHeight: normalizedOpts.minHeight,
      ...normalizedOpts,
      events: {
        onChange: ({ data }: { data: string }) => {
          if (onChangeRef.current) {
            onChangeRef.current(data);
          }
        },
        onClick: ({ event }: { event: any }) => {
          saveCurrentRange(editor);
          if (onClickRef.current) {
            onClickRef.current(event as MouseEvent);
          }
        },
        onKeyUp: ({ event }: { event: any }) => {
          saveCurrentRange(editor);
          if (onKeyUpRef.current) {
            onKeyUpRef.current(event as KeyboardEvent);
          }
        },
        onMouseUp: ({ event }: { event: any }) => {
          saveCurrentRange(editor);
          if (onMouseUpRef.current) {
            onMouseUpRef.current(event as MouseEvent);
          }
        },
        onImageUploadBefore: async ({ $, info }: any) => {
          saveCurrentRange($);
          if (onImageUploadBeforeRef.current) {
            const files = Array.from(info?.files || []) as File[];
            
            // Custom uploadHandler passed to user callback
            const customUploadHandler = (response?: any) => {
              try {
                $.ui?.hideLoading?.();
                $.plugins?.image?.modal?.close?.();
              } catch (e) {}

              // Pulihkan posisi kursor text yang tersimpan sebelum modal dibuka
              // agar gambar disisipkan persis pada posisi kursor text terakhir pengguna
              const wysiwyg = $.frameContext.get('wysiwyg');
              if (savedRangeRef.current && wysiwyg && wysiwyg.contains(savedRangeRef.current.commonAncestorContainer)) {
                try {
                  $.focusManager.focus();
                  $.selection.setRange(savedRangeRef.current);
                } catch (e) {
                  console.warn('Gagal memulihkan posisi kursor:', e);
                }
              }

              if (response && response.result && response.result.length > 0) {
                const fileList = response.result;
                for (let i = 0; i < fileList.length; i++) {
                  const item = fileList[i];
                  const fileMeta = { name: item.name || '', size: item.size || 0 };
                  if ($.plugins?.image?.create) {
                    $.plugins.image.create(
                      item.url,
                      info?.anchor || null,
                      info?.inputWidth || 'auto',
                      info?.inputHeight || 'auto',
                      info?.align || 'center',
                      fileMeta,
                      info?.alt || item.name || '',
                      i === fileList.length - 1
                    );
                  } else {
                    $.html.insert(`<img src="${item.url}" alt="${fileMeta.name}" />`);
                  }
                }

                // Segera sinkronkan konten terbaru ke parent (ArticleEditor / SEO analyzer)
                if (onChangeRef.current) {
                  try {
                    onChangeRef.current($.html.get());
                  } catch (e) {}
                }
              }
            };

            const result = onImageUploadBeforeRef.current(files, info, customUploadHandler);
            if (result === false) return false;
            // Return false to prevent SunEditor default upload / Base64 conversion
            return false;
          }
          // Kembalikan false jika tidak ada upload handler untuk mencegah SunEditor membuat Base64
          return false;
        },
      },
    }) as any;

    // Backward-compatibility bridge for ref methods used in CMS
    if (!editor.getContents) {
      editor.getContents = (_clean?: boolean) => editor.$.html.get();
    }
    if (!editor.insertHTML) {
      editor.insertHTML = (html: string) => editor.$.html.insert(html);
    }
    if (!editor.getSelection) {
      editor.getSelection = () => editor.$.selection.get();
    }
    if (!editor.focus) {
      editor.focus = () => editor.$.focusManager.focus();
    }
    if (!editor.setContents) {
      editor.setContents = (html: string) => editor.$.html.set(html);
    }

    // Fix SunEditor v3: Handle file selection name display and remove action in image modal
    const handleFileInputChange = (target: HTMLInputElement) => {
      const wrapper = target.closest('.se-flex-input-wrapper') as HTMLElement | null;
      if (!wrapper) return;
      const files = target.files ? Array.from(target.files) : [];
      const fileCnt = wrapper.querySelector('.se-input-file-cnt') as HTMLElement | null;
      const fileUp = wrapper.querySelector('.se-input-file-icon-up') as HTMLElement | null;
      const fileSelected = wrapper.querySelector('.se-input-file-icon-files') as HTMLElement | null;

      if (files.length > 1) {
        if (fileUp) fileUp.style.display = 'none';
        if (fileSelected) fileSelected.style.display = 'inline-block';
        if (fileCnt) {
          fileCnt.style.display = 'inline-block';
          fileCnt.textContent = ` ..${files.length} file dipilih`;
        }
      } else if (files.length > 0) {
        if (fileUp) fileUp.style.display = 'none';
        if (fileSelected) fileSelected.style.display = 'none';
        if (fileCnt) {
          fileCnt.style.display = 'inline-block';
          fileCnt.textContent = files[0].name;
        }

        // Auto-fill alternative text if currently empty
        const modalContent = target.closest('.se-modal-content');
        if (modalContent) {
          const altInput = modalContent.querySelector('input._se_image_alt') as HTMLInputElement | null;
          if (altInput && !altInput.value) {
            const cleanName = files[0].name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
            altInput.value = cleanName;
            altInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      } else {
        if (fileUp) fileUp.style.display = '';
        if (fileSelected) fileSelected.style.display = 'none';
        if (fileCnt) {
          fileCnt.style.display = 'none';
          fileCnt.textContent = '';
        }
      }
    };

    const handleFileRemoveClick = (button: HTMLElement) => {
      const container = button.closest('.se-modal-form-files');
      if (!container) return;
      const wrapper = container.querySelector('.se-flex-input-wrapper') as HTMLElement | null;
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
      if (wrapper) {
        const fileCnt = wrapper.querySelector('.se-input-file-cnt') as HTMLElement | null;
        const fileUp = wrapper.querySelector('.se-input-file-icon-up') as HTMLElement | null;
        const fileSelected = wrapper.querySelector('.se-input-file-icon-files') as HTMLElement | null;
        if (fileUp) fileUp.style.display = '';
        if (fileSelected) fileSelected.style.display = 'none';
        if (fileCnt) {
          fileCnt.style.display = 'none';
          fileCnt.textContent = '';
        }
      }
    };

    const onGlobalChange = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'file') {
        if (target.classList.contains('__se__file_input') || target.closest('.se-flex-input-wrapper')) {
          handleFileInputChange(target as HTMLInputElement);
        }
      }
    };

    const onGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const removeBtn = target.closest('.se-file-remove') as HTMLElement | null;
      if (removeBtn) {
        handleFileRemoveClick(removeBtn);
      }
    };

    const onSelectionChange = () => {
      saveCurrentRange(editor);
    };

    document.addEventListener('change', onGlobalChange, true);
    document.addEventListener('click', onGlobalClick, true);
    document.addEventListener('selectionchange', onSelectionChange, true);

    // Fix SunEditor v3 bug: Modal remains stuck open when updating an existing image (isUpdate === true)
    if (editor.$.plugins?.image) {
      const imgPlugin = editor.$.plugins.image;

      // Tangkap dan simpan range kursor tepat saat tombol modal gambar diklik
      const origImageOpen = imgPlugin.open?.bind(imgPlugin);
      if (origImageOpen) {
        imgPlugin.open = function (...args: any[]) {
          saveCurrentRange(editor);
          return origImageOpen(...args);
        };
      }
      const origModalInit = imgPlugin.modalInit?.bind(imgPlugin);
      if (origModalInit) {
        imgPlugin.modalInit = function () {
          origModalInit();
          if (imgPlugin.fileModalWrapper) {
            const fileCnt = imgPlugin.fileModalWrapper.querySelector('.se-input-file-cnt') as HTMLElement | null;
            const fileUp = imgPlugin.fileModalWrapper.querySelector('.se-input-file-icon-up') as HTMLElement | null;
            if (fileUp) fileUp.style.display = '';
            if (fileCnt) {
              fileCnt.style.display = 'none';
              fileCnt.textContent = '';
            }
          }
        };
      }

      const origModalAction = imgPlugin.modalAction.bind(imgPlugin);
      imgPlugin.modalAction = async function () {
        const isUpdate = this.modal?.isUpdate;
        const res = await origModalAction();
        if (isUpdate && res === false) {
          try {
            this.modal?.close?.();
            this.$.ui?.hideLoading?.();
          } catch (e) {}
          if (onChangeRef.current) {
            try {
              onChangeRef.current(editor.$.html.get());
            } catch (e) {}
          }
          return true;
        }
        return res;
      };
    }

    editorInstanceRef.current = editor;

    if (getSunEditorInstanceRef.current) {
      getSunEditorInstanceRef.current(editor);
    }

    return () => {
      document.removeEventListener('change', onGlobalChange, true);
      document.removeEventListener('click', onGlobalClick, true);
      document.removeEventListener('selectionchange', onSelectionChange, true);
      if (editorInstanceRef.current) {
        try {
          editorInstanceRef.current.destroy();
        } catch (e) {}
        editorInstanceRef.current = null;
      }
    };
  }, []);

  // Sync content when defaultValue or setContents updates dynamically from outside
  useEffect(() => {
    const targetContent = setContents !== undefined ? setContents : defaultValue;
    if (targetContent !== undefined && editorInstanceRef.current) {
      try {
        const live = editorInstanceRef.current.$.html.get();
        if (live !== targetContent) {
          if (setContents !== undefined || !live || live === '<p><br></p>' || live === '<p></p>') {
            editorInstanceRef.current.$.html.set(targetContent);
          }
        }
      } catch (e) {}
    }
  }, [setContents, defaultValue]);

  return (
    <div className="sun-editor-wrapper w-full h-full">
      <textarea ref={textareaRef} style={{ display: 'none' }} />
    </div>
  );
};

export default SunEditorWrapper;
