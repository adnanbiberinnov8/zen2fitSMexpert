# Design System

A comprehensive design system for building consistent, professional applications. Based on the Premium Navy theme with full dark mode support.

---

## 1. Color Palette

### Primary Colors (Deep Navy)

| Token | Light Mode | Dark Mode | Usage |
|-------|-----------|-----------|-------|
| `--primary` | `#1E3A5F` | `#2A4A70` | Buttons, links, active states |
| `--primary-dark` | `#0F1F33` | `#1E3A5F` | Hover states, emphasis |
| `--primary-light` | `#2A4A70` | `#3A5A80` | Subtle highlights |
| `--primary-foreground` | `#FFFFFF` | `#FFFFFF` | Text on primary |

### Neutral Colors

| Token | Light Mode | Dark Mode | Usage |
|-------|-----------|-----------|-------|
| `--background` | `#FAFBFC` | `#0F1F33` | Page background |
| `--foreground` | `#4B5563` | `#E5E7EB` | Body text |
| `--muted` | `#F5F6F8` | `#1A2332` | Subtle backgrounds |
| `--muted-foreground` | `#9CA3AF` | `#9CA3AF` | Secondary text |
| `--card` | `#FFFFFF` | `rgba(255,255,255,0.05)` | Card backgrounds |
| `--card-foreground` | `#1E3A5F` | `#E5E7EB` | Card text |

### Status Colors

| Token | Value | Usage |
|-------|-------|-------|
| `--success` | `#059669` | Success messages, positive actions |
| `--warning` | `#D97706` | Warnings, caution states |
| `--error` | `#DC2626` | Errors, destructive actions |
| `--info` | `#0284C7` | Information, neutral alerts |
| `--destructive` | `#DC2626` | Delete buttons, danger zones |

### Border & Input

| Token | Light Mode | Dark Mode |
|-------|-----------|-----------|
| `--border` | `rgba(30,58,95,0.08)` | `rgba(255,255,255,0.1)` |
| `--input` | `#E8EAED` | `rgba(255,255,255,0.1)` |
| `--ring` | `#1E3A5F` | `#2A4A70` |

### Shadows

```css
--shadow-sm: 0 2px 4px rgba(30, 58, 95, 0.03);
--shadow-md: 0 4px 12px rgba(30, 58, 95, 0.05);
--shadow-lg: 0 12px 24px rgba(30, 58, 95, 0.08);
--shadow-xl: 0 24px 48px rgba(30, 58, 95, 0.12);
```

---

## 2. Typography

### Font Stack

```css
font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
letter-spacing: -0.01em;
line-height: 1.6;
```

### Heading Scale

| Element | Class | Size | Letter Spacing |
|---------|-------|------|----------------|
| H1 | `text-4xl font-bold` | 36px | -0.02em |
| H2 | `text-3xl font-semibold` | 30px | -0.02em |
| H3 | `text-2xl font-semibold` | 24px | -0.02em |
| H4 | `text-xl font-medium` | 20px | -0.02em |
| H5 | `text-lg font-medium` | 18px | -0.02em |
| H6 | `text-base font-medium` | 16px | -0.02em |

### Body Text

| Style | Class | Usage |
|-------|-------|-------|
| Body | `text-base text-foreground` | Default paragraph text |
| Small | `text-sm text-muted-foreground` | Secondary info, captions |
| Tiny | `text-xs text-muted-foreground` | Labels, metadata |

### Usage Examples

```tsx
<h1 className="text-4xl font-bold tracking-tight">Page Title</h1>
<h2 className="text-2xl font-semibold">Section Heading</h2>
<p className="text-muted-foreground">Secondary description text</p>
<span className="text-xs text-muted-foreground">Metadata</span>
```

---

## 3. Spacing Scale

Based on Tailwind's 4px unit system:

| Token | Value | Usage |
|-------|-------|-------|
| `1` | 4px | Minimal gaps |
| `2` | 8px | Tight spacing, inline elements |
| `3` | 12px | Small gaps |
| `4` | 16px | Standard padding, gaps |
| `6` | 24px | Section padding |
| `8` | 32px | Large sections |
| `12` | 48px | Page-level spacing |

### Component Spacing

| Component | Padding | Gap |
|-----------|---------|-----|
| Card | `p-6` (24px) | `space-y-4` |
| Card Header | `space-y-1.5` | - |
| Button (default) | `h-10 px-4` | - |
| Button (sm) | `h-9 px-3` | - |
| Button (lg) | `h-11 px-8` | - |
| Form fields | `space-y-4` | - |
| Table cells | `p-4` | - |

---

## 4. Border Radius

```css
--radius: 0.75rem; /* 12px - base radius */
```

| Size | Class | Value |
|------|-------|-------|
| Large | `rounded-lg` | 12px |
| Medium | `rounded-md` | 10px |
| Small | `rounded-sm` | 8px |

---

## 5. Components

### Buttons

```tsx
import { Button } from "@/components/ui/button"

// Variants
<Button variant="default">Primary Action</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="outline">Outline</Button>
<Button variant="ghost">Ghost</Button>
<Button variant="destructive">Delete</Button>
<Button variant="link">Link Style</Button>

// Sizes
<Button size="sm">Small</Button>
<Button size="default">Default</Button>
<Button size="lg">Large</Button>
<Button size="icon"><Icon /></Button>
```

### Cards

```tsx
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card"

<Card>
  <CardHeader>
    <CardTitle>Card Title</CardTitle>
    <CardDescription>Optional description</CardDescription>
  </CardHeader>
  <CardContent>
    {/* Content */}
  </CardContent>
  <CardFooter>
    {/* Actions */}
  </CardFooter>
</Card>
```

### Forms

```tsx
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

const form = useForm({
  resolver: zodResolver(schema),
  defaultValues: { field: "" }
})

<Form {...form}>
  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
    <FormField
      control={form.control}
      name="field"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Label</FormLabel>
          <FormControl>
            <Input {...field} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
    <Button type="submit">Submit</Button>
  </form>
</Form>
```

### Tables

```tsx
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table"

<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Column 1</TableHead>
      <TableHead>Column 2</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    <TableRow>
      <TableCell>Data 1</TableCell>
      <TableCell>Data 2</TableCell>
    </TableRow>
  </TableBody>
</Table>
```

### Dialogs

```tsx
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"

<Dialog>
  <DialogTrigger asChild>
    <Button>Open Dialog</Button>
  </DialogTrigger>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Dialog Title</DialogTitle>
      <DialogDescription>Description text</DialogDescription>
    </DialogHeader>
    {/* Content */}
    <DialogFooter>
      <Button>Confirm</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

### Badges

```tsx
import { Badge } from "@/components/ui/badge"

<Badge variant="default">Default</Badge>
<Badge variant="secondary">Secondary</Badge>
<Badge variant="outline">Outline</Badge>
<Badge variant="destructive">Error</Badge>

// Status badges with custom colors
<Badge className="bg-green-100 text-green-800">Active</Badge>
<Badge className="bg-yellow-100 text-yellow-800">Pending</Badge>
<Badge className="bg-red-100 text-red-800">Failed</Badge>
```

---

## 6. Layout Patterns

### Page Structure

```tsx
// With sidebar (desktop: fixed sidebar, mobile: sheet)
<div className="flex min-h-screen">
  <Sidebar className="hidden md:flex w-64 fixed h-full" />
  <main className="flex-1 md:ml-64">
    <div className="p-6">
      {/* Page content */}
    </div>
  </main>
</div>
```

### Page Header

```tsx
<div className="flex items-center justify-between mb-6">
  <div>
    <h1 className="text-2xl font-bold">Page Title</h1>
    <p className="text-muted-foreground">Page description</p>
  </div>
  <Button>Action</Button>
</div>
```

### Content Cards

```tsx
<div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
  <Card>{/* Card 1 */}</Card>
  <Card>{/* Card 2 */}</Card>
  <Card>{/* Card 3 */}</Card>
</div>
```

### Full-width Table Card

```tsx
<Card>
  <CardHeader>
    <div className="flex items-center justify-between">
      <CardTitle>Data Table</CardTitle>
      <div className="flex gap-2">
        <Input placeholder="Search..." className="w-64" />
        <Button variant="outline">Filter</Button>
      </div>
    </div>
  </CardHeader>
  <CardContent>
    <Table>{/* Table content */}</Table>
  </CardContent>
</Card>
```

---

## 7. Dark Mode

### Implementation

```tsx
// tailwind.config.ts
export default {
  darkMode: ["class"],
  // ...
}

// ThemeProvider component
const [theme, setTheme] = useState<"light" | "dark">("light")

useEffect(() => {
  document.documentElement.classList.toggle("dark", theme === "dark")
  localStorage.setItem("theme", theme)
}, [theme])

// Toggle button
<Button variant="ghost" size="icon" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
  {theme === "light" ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
</Button>
```

### Best Practices

1. Always define both light and dark tokens in CSS variables
2. Use semantic color names (`foreground`, `muted`) not raw colors
3. Test both modes during development
4. Use `bg-background text-foreground` for base containers

---

## 8. Motion & Transitions

### Standard Transitions

```css
transition-colors: 200ms ease;
transition-all: 200ms ease;
```

### Usage

```tsx
// Interactive elements
<Button className="transition-colors hover:bg-primary/90">
  Click me
</Button>

// Cards with hover
<Card className="transition-shadow hover:shadow-lg">
  Content
</Card>
```

### Animations

```tsx
// Accordion animation (built-in)
animate-accordion-down
animate-accordion-up

// Loading spinner
<Loader2 className="h-4 w-4 animate-spin" />
```

---

## 9. Icons

Use `lucide-react` for UI icons and `react-icons/si` for brand logos.

```tsx
import { Plus, Settings, User, Search, ChevronRight } from "lucide-react"
import { SiGoogle, SiStripe } from "react-icons/si"

// Icon in button
<Button>
  <Plus className="h-4 w-4 mr-2" />
  Add Item
</Button>

// Icon button
<Button variant="ghost" size="icon">
  <Settings className="h-5 w-5" />
</Button>
```

### Icon Sizes

| Context | Size | Class |
|---------|------|-------|
| Button with text | 16px | `h-4 w-4` |
| Icon button | 20px | `h-5 w-5` |
| Feature icon | 24px | `h-6 w-6` |
| Large display | 32px+ | `h-8 w-8` |

---

## 10. Data Test IDs

Add `data-testid` to interactive and meaningful elements:

```tsx
// Interactive elements
<Button data-testid="button-submit">Submit</Button>
<Input data-testid="input-email" />
<Link data-testid="link-profile">Profile</Link>

// Display elements
<span data-testid="text-username">{username}</span>
<Badge data-testid="status-payment">{status}</Badge>

// Dynamic elements (include unique ID)
<Card data-testid={`card-product-${product.id}`}>
<TableRow data-testid={`row-user-${user.id}`}>
```

---

## 11. CSS Variables Reference

Copy this to your `index.css`:

```css
:root {
  /* Background & Foreground */
  --background: #FAFBFC;
  --foreground: #4B5563;
  --muted: #F5F6F8;
  --muted-foreground: #9CA3AF;
  --popover: #FFFFFF;
  --popover-foreground: #1E3A5F;
  --card: #FFFFFF;
  --card-foreground: #1E3A5F;
  --border: rgba(30, 58, 95, 0.08);
  --input: #E8EAED;
  
  /* Primary - Deep Navy */
  --primary: #1E3A5F;
  --primary-dark: #0F1F33;
  --primary-light: #2A4A70;
  --primary-foreground: #FFFFFF;
  
  /* Secondary */
  --secondary: #4B5563;
  --secondary-foreground: #FFFFFF;
  
  /* Accent */
  --accent: rgba(30, 58, 95, 0.05);
  --accent-foreground: #1E3A5F;
  
  /* Destructive */
  --destructive: #DC2626;
  --destructive-foreground: #FFFFFF;
  
  /* Ring & Radius */
  --ring: #1E3A5F;
  --radius: 0.75rem;

  /* Status Colors */
  --success: #059669;
  --warning: #D97706;
  --error: #DC2626;
  --info: #0284C7;

  /* Shadows */
  --shadow-sm: 0 2px 4px rgba(30, 58, 95, 0.03);
  --shadow-md: 0 4px 12px rgba(30, 58, 95, 0.05);
  --shadow-lg: 0 12px 24px rgba(30, 58, 95, 0.08);
  --shadow-xl: 0 24px 48px rgba(30, 58, 95, 0.12);

  /* Sidebar */
  --sidebar-background: rgba(255, 255, 255, 0.85);
  --sidebar-foreground: #4B5563;
  --sidebar-accent: #1E3A5F;
  --sidebar-accent-foreground: #FFFFFF;
}

.dark {
  --background: #0F1F33;
  --foreground: #E5E7EB;
  --muted: #1A2332;
  --muted-foreground: #9CA3AF;
  --popover: #1A2332;
  --popover-foreground: #E5E7EB;
  --card: rgba(255, 255, 255, 0.05);
  --card-foreground: #E5E7EB;
  --border: rgba(255, 255, 255, 0.1);
  --input: rgba(255, 255, 255, 0.1);
  
  --primary: #2A4A70;
  --primary-dark: #1E3A5F;
  --primary-light: #3A5A80;
  --primary-foreground: #FFFFFF;
  
  --secondary: #1A2332;
  --secondary-foreground: #E5E7EB;
  
  --accent: rgba(255, 255, 255, 0.05);
  --accent-foreground: #E5E7EB;
  
  --ring: #2A4A70;

  --sidebar-background: rgba(26, 35, 50, 0.85);
  --sidebar-foreground: #E5E7EB;
  --sidebar-accent: #2A4A70;
  --sidebar-accent-foreground: #FFFFFF;
}

@layer base {
  * {
    @apply border-border;
  }
  body {
    @apply font-sans antialiased bg-background text-foreground;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    letter-spacing: -0.01em;
    line-height: 1.6;
  }
  h1, h2, h3, h4, h5, h6 {
    letter-spacing: -0.02em;
  }
}
```

---

## 12. Quick Start Checklist

When creating a new app with this design system:

- [ ] Copy CSS variables to `index.css`
- [ ] Configure Tailwind with `darkMode: ["class"]`
- [ ] Install shadcn/ui components
- [ ] Set up Inter font (Google Fonts or local)
- [ ] Create ThemeProvider for dark mode toggle
- [ ] Use semantic color tokens (not raw hex values)
- [ ] Add `data-testid` attributes to interactive elements
- [ ] Test both light and dark modes
