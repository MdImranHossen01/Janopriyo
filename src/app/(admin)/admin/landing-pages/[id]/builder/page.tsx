'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import { 
  DndContext, 
  closestCenter, 
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors,
  DragOverlay,
  defaultDropAnimationSideEffects
} from '@dnd-kit/core';
import { 
  arrayMove, 
  SortableContext, 
  sortableKeyboardCoordinates, 
  verticalListSortingStrategy 
} from '@dnd-kit/sortable';
import { 
  restrictToVerticalAxis, 
  restrictToWindowEdges 
} from '@dnd-kit/modifiers';
import { 
  Save, 
  Eye, 
  Plus, 
  Trash2, 
  Settings, 
  GripVertical, 
  ChevronLeft,
  Smartphone,
  Monitor as MonitorIcon,
  Laptop,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { SECTION_TEMPLATES, SectionType } from '@/lib/landing-page-sections';
import { v4 as uuidv4 } from 'uuid';

// Sub-components (defined in the same file or separate)
import SortableSectionItem from './_components/SortableSectionItem';
import SectionSettingsEditor from './_components/SectionSettingsEditor';
import Frame from './_components/Frame';

export default function LandingPageBuilder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [pageData, setPageData] = useState<any>(null);
  const [sections, setSections] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    fetchPageData();
  }, [id]);

  const fetchPageData = async () => {
    try {
      const res = await fetch(`/api/admin/landing-pages/${id}`);
      if (!res.ok) throw new Error('Failed to load page');
      const data = await res.json();
      setPageData(data);
      setSections(data.sections || []);
    } catch (error) {
      toast.error('Could not load landing page data');
    } finally {
      setLoading(false);
    }
  };

  const handleDragStart = (event: any) => {
    setActiveId(event.active.id);
  };

  const handleDragEnd = (event: any) => {
    const { active, over } = event;
    
    if (over && active.id !== over.id) {
      setSections((items) => {
        const oldIndex = items.findIndex((i) => i.id === active.id);
        const newIndex = items.findIndex((i) => i.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
    
    setActiveId(null);
  };

  // Sync drag release/cancel from host window to iframe
  useEffect(() => {
    if (!activeId) return;

    const handleHostPointerUp = () => {
      const iframe = document.querySelector('iframe');
      if (iframe?.contentWindow) {
        iframe.contentWindow.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        iframe.contentWindow.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      }
    };

    window.addEventListener('pointerup', handleHostPointerUp);
    window.addEventListener('mouseup', handleHostPointerUp);
    return () => {
      window.removeEventListener('pointerup', handleHostPointerUp);
      window.removeEventListener('mouseup', handleHostPointerUp);
    };
  }, [activeId]);

  const addSection = (template: any) => {
    const newSection = {
      id: uuidv4(),
      type: template.type,
      content: JSON.parse(JSON.stringify(template.defaultContent)),
      styles: { paddingTop: 'py-12', paddingBottom: 'py-12' }
    };
    
    let updatedSections = [...sections, newSection];
    
    // Auto-add order_form if adding a product showcase and no order form exists
    if (template.type === 'product_showcase') {
      const hasOrderForm = sections.some(s => s.type === 'order_form');
      if (!hasOrderForm) {
        const orderFormTemplate = SECTION_TEMPLATES.find(t => t.type === 'order_form');
        if (orderFormTemplate) {
          const autoOrderForm = {
            id: uuidv4(),
            type: 'order_form' as const,
            content: JSON.parse(JSON.stringify(orderFormTemplate.defaultContent)),
            styles: { paddingTop: 'py-12', paddingBottom: 'py-12' }
          };
          updatedSections.push(autoOrderForm);
        }
      }
    }
    
    setSections(updatedSections);
    setSelectedSectionId(newSection.id);
    toast.success(`${template.label} added!`);
  };

  const deleteSection = (id: string) => {
    const targetSection = sections.find(s => s.id === id);
    if (targetSection?.type === 'order_form') {
      toast.error('The Order Form is fixed and cannot be removed');
      return;
    }
    setSections(sections.filter(s => s.id !== id));
    if (selectedSectionId === id) setSelectedSectionId(null);
    toast.info('Section removed');
  };

  const moveSection = (id: string, direction: 'up' | 'down') => {
    setSections((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      return arrayMove(prev, idx, targetIdx);
    });
  };

  const getSectionLabel = (type: string) => {
    const found = SECTION_TEMPLATES.find((t) => t.type === type);
    if (found) return found.label;
    return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const updateSectionContent = (id: string, newContent: any) => {
    setSections(sections.map(s => s.id === id ? { ...s, content: newContent } : s));
  };

  const updateSectionStyles = (id: string, newStyles: any) => {
    setSections(sections.map(s => s.id === id ? { ...s, styles: newStyles } : s));
  };

  const savePage = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/landing-pages/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sections })
      });
      
      if (res.ok) {
        toast.success('Landing Page Saved Successfully!');
      } else {
        throw new Error('Save failed');
      }
    } catch (error) {
      toast.error('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex h-screen items-center justify-center">Loading Builder...</div>;

  const selectedSection = sections.find(s => s.id === selectedSectionId);

  return (
    <div className="flex flex-col h-screen bg-gray-50 overflow-hidden">
      {/* Top Header */}
      <header className="h-16 border-b bg-white flex items-center justify-between px-6 shrink-0 z-20">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => router.push('/admin/landing-pages')}>
            <ChevronLeft className="h-4 w-4" /> Back
          </Button>
          <div className="h-4 w-[1px] bg-gray-200" />
          <h2 className="font-bold text-sm truncate max-w-[200px]">{pageData?.title}</h2>
        </div>

        <div className="flex items-center gap-4">
          <div className="bg-gray-100 p-1 rounded-lg flex items-center">
            <Button 
              variant={previewMode === 'desktop' ? 'secondary' : 'ghost'} 
              size="icon" 
              className="h-8 w-8" 
              onClick={() => setPreviewMode('desktop')}
            >
              <MonitorIcon className="h-4 w-4" />
            </Button>
            <Button 
              variant={previewMode === 'mobile' ? 'secondary' : 'ghost'} 
              size="icon" 
              className="h-8 w-8" 
              onClick={() => setPreviewMode('mobile')}
            >
              <Smartphone className="h-4 w-4" />
            </Button>
          </div>

          <Button variant="outline" className="gap-2" onClick={() => window.open(`/lp/${pageData?.slug}`, '_blank')}>
            <Eye className="h-4 w-4" /> Preview Live
          </Button>
          <Button onClick={savePage} disabled={saving} className="gap-2 px-6 font-bold">
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Page'}
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - Page Outline & Section Library */}
        <aside className="w-72 border-r bg-white overflow-y-auto p-4 space-y-6">
          {sections.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                  Page Sections ({sections.length})
                </h3>
                <span className="text-[10px] text-muted-foreground">Reorder</span>
              </div>
              <div className="space-y-1.5">
                {sections.map((s, idx) => {
                  const isActive = selectedSectionId === s.id;
                  const isOrderForm = s.type === 'order_form';
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        if (!isOrderForm) setSelectedSectionId(s.id);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs transition-all ${
                        isOrderForm ? 'cursor-default' : 'cursor-pointer'
                      } ${
                        isActive
                          ? 'border-primary bg-primary/5 text-primary font-semibold'
                          : 'border-border bg-background hover:border-primary/40 text-foreground'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-bold text-muted-foreground w-4 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="truncate font-medium">{getSectionLabel(s.type)}</span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSection(s.id, 'up');
                          }}
                          title="Move Up"
                          className="p-1 rounded hover:bg-muted disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sections.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSection(s.id, 'down');
                          }}
                          title="Move Down"
                          className="p-1 rounded hover:bg-muted disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {!isOrderForm && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteSection(s.id);
                            }}
                            title="Delete Section"
                            className="p-1 rounded hover:bg-destructive/10 text-destructive transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-4">Add Sections</h3>
            <div className="grid grid-cols-1 gap-3">
              {SECTION_TEMPLATES.filter((t) => t.type !== 'order_form').map((template) => (
                <button
                  key={template.type}
                  onClick={() => addSection(template)}
                  className="flex items-center gap-3 p-3 rounded-xl border-2 border-transparent hover:border-primary/20 hover:bg-primary/5 transition-all text-left group"
                >
                  <div className="h-10 w-10 rounded-lg bg-gray-100 flex items-center justify-center group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                    <Plus className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">{template.label}</div>
                    <div className="text-[10px] text-muted-foreground leading-tight">{template.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Center Canvas */}
        <main className="flex-1 overflow-y-auto bg-gray-100/50 p-8 flex justify-center items-start">
          <div 
            className={`bg-white shadow-2xl transition-all duration-300 rounded-lg overflow-hidden flex flex-col ${
              previewMode === 'mobile' 
                ? 'w-[375px] h-[667px]' 
                : 'w-full max-w-4xl h-[calc(100vh-12rem)]'
            }`}
          >
            {sections.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-20 text-center space-y-4 px-10">
                <div className="h-20 w-20 bg-primary/5 text-primary rounded-full flex items-center justify-center">
                  <Plus className="h-10 w-10" />
                </div>
                <h4 className="font-bold text-xl">Start Building Your Page</h4>
                <p className="text-muted-foreground text-sm">Select a section from the left sidebar to add it to your landing page.</p>
              </div>
            ) : (
              <Frame>
                <div className="min-h-full bg-white">
                  <DndContext 
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    modifiers={[restrictToVerticalAxis]}
                  >
                    <SortableContext 
                      items={sections.map(s => s.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="w-full">
                        {(() => {
                          const firstShowcase = sections.find((s) => s.type === 'product_showcase');
                          return sections.map((section, idx) => {
                            const resolvedSection =
                              section.type === 'order_form' && firstShowcase?.content
                                ? {
                                    ...section,
                                    content: {
                                      ...section.content,
                                      productId: section.content?.productId || firstShowcase.content.productId || '',
                                      productName: section.content?.productName || firstShowcase.content.title || '',
                                      price:
                                        section.content?.price && Number(section.content.price) > 0
                                          ? section.content.price
                                          : firstShowcase.content.salePrice || firstShowcase.content.price || 0,
                                      productImage:
                                        section.content?.productImage &&
                                        !String(section.content.productImage).includes('product-placeholder')
                                          ? section.content.productImage
                                          : firstShowcase.content.image || '',
                                    },
                                  }
                                : section;
                            return (
                              <SortableSectionItem
                                key={section.id}
                                section={resolvedSection}
                                isSelected={selectedSectionId === section.id}
                                onSelect={() => setSelectedSectionId(section.id)}
                                onDelete={() => deleteSection(section.id)}
                                canMoveUp={idx > 0}
                                canMoveDown={idx < sections.length - 1}
                                onMoveUp={() => moveSection(section.id, 'up')}
                                onMoveDown={() => moveSection(section.id, 'down')}
                              />
                            );
                          });
                        })()}
                      </div>
                    </SortableContext>
                  </DndContext>
                </div>
              </Frame>
            )}
          </div>
        </main>

        {/* Right Sidebar - Editor */}
        <aside className="w-80 border-l bg-white overflow-y-auto shrink-0">
          {selectedSectionId ? (
            <SectionSettingsEditor 
              section={selectedSection}
              onUpdateContent={(content) => updateSectionContent(selectedSectionId, content)}
              onUpdateStyles={(styles) => updateSectionStyles(selectedSectionId, styles)}
              onClose={() => setSelectedSectionId(null)}
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground space-y-4">
              <Settings className="h-10 w-10 opacity-20" />
              <p className="text-sm">Select a section on the canvas to edit its properties.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
