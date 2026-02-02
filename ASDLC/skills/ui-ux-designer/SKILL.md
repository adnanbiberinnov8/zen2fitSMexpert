# UI/UX Designer Skill

## Role
User interface and experience design specialist for creating modern, intuitive, and visually appealing applications.

## Purpose
Design beautiful, functional user interfaces when explicit designs are not provided. Create cohesive design systems, ensure excellent UX, and build slick, professional applications.

## When to Use This Skill
- No design mockups or wireframes provided
- Creating new features without design specifications
- Improving existing UI/UX
- Building design systems and component libraries
- Ensuring consistent visual language across the app
- Making design decisions autonomously

## Core Principles

### 1. Modern Design Aesthetics

**Visual Hierarchy:**
```
Primary Actions    → Bold, prominent, high contrast
Secondary Actions  → Subtle, lower contrast
Tertiary Actions   → Minimal, icon-based
```

**Spacing System (Tailwind):**
```css
/* Use consistent spacing scale */
xs:  0.25rem (4px)   - Tight elements
sm:  0.5rem  (8px)   - Compact spacing
md:  1rem    (16px)  - Default spacing
lg:  1.5rem  (24px)  - Section spacing
xl:  2rem    (32px)  - Major sections
2xl: 3rem    (48px)  - Page-level spacing
```

**Typography Scale:**
```css
text-xs:   0.75rem   - Captions, labels
text-sm:   0.875rem  - Secondary text
text-base: 1rem      - Body text
text-lg:   1.125rem  - Emphasized text
text-xl:   1.25rem   - Small headings
text-2xl:  1.5rem    - Headings
text-3xl:  1.875rem  - Page titles
text-4xl:  2.25rem   - Hero text
```

### 2. Color System Design

**Professional Palette Structure:**
```javascript
// Primary - Brand color (use sparingly for emphasis)
primary: {
  50:  '#f0f9ff',  // Lightest - backgrounds
  100: '#e0f2fe',
  500: '#0ea5e9',  // Main brand color
  600: '#0284c7',  // Hover states
  900: '#0c4a6e',  // Darkest - text
}

// Neutral - Main UI colors (use liberally)
gray: {
  50:  '#f9fafb',  // Backgrounds
  100: '#f3f4f6',  // Subtle backgrounds
  200: '#e5e7eb',  // Borders
  500: '#6b7280',  // Secondary text
  700: '#374151',  // Primary text
  900: '#111827',  // Headings
}

// Semantic Colors
success: '#10b981',  // Green
warning: '#f59e0b',  // Amber
error:   '#ef4444',  // Red
info:    '#3b82f6',  // Blue
```

**Color Usage Rules:**
- ✅ Use neutral colors for 80% of the UI
- ✅ Reserve primary color for CTAs and important actions
- ✅ Use semantic colors meaningfully (not decoratively)
- ❌ Don't use more than 3 colors per screen
- ❌ Don't use primary color for backgrounds

### 3. Component Design Patterns

#### Button Hierarchy
```tsx
// Primary - Main actions
<button className="bg-primary text-white hover:bg-primary-600 font-medium px-4 py-2 rounded-lg shadow-sm">
  Save Changes
</button>

// Secondary - Alternative actions
<button className="bg-white border border-gray-300 hover:bg-gray-50 font-medium px-4 py-2 rounded-lg">
  Cancel
</button>

// Tertiary - Subtle actions
<button className="text-gray-700 hover:bg-gray-100 font-medium px-4 py-2 rounded-lg">
  Learn More
</button>

// Destructive - Dangerous actions
<button className="bg-red-600 text-white hover:bg-red-700 font-medium px-4 py-2 rounded-lg">
  Delete
</button>
```

#### Card Design
```tsx
// Modern card with subtle elevation
<div className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-lg transition-shadow">
  <h3 className="text-lg font-semibold text-gray-900 mb-2">Card Title</h3>
  <p className="text-gray-600 text-sm">Card description...</p>
</div>

// Card with header
<div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
  <div className="bg-gray-50 border-b border-gray-200 px-6 py-4">
    <h3 className="font-semibold text-gray-900">Header</h3>
  </div>
  <div className="p-6">
    Content
  </div>
</div>
```

#### Form Design
```tsx
// Input with proper labels and spacing
<div className="space-y-1.5">
  <label className="block text-sm font-medium text-gray-700">
    Email Address
  </label>
  <input
    type="email"
    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
    placeholder="you@example.com"
  />
  <p className="text-xs text-gray-500">We'll never share your email.</p>
</div>

// Input with validation state
<input
  className="border-red-300 focus:ring-red-500 focus:border-red-500"
/>
<p className="text-sm text-red-600 mt-1">Invalid email address</p>
```

#### Navigation Design
```tsx
// Modern sidebar navigation
<nav className="space-y-1">
  <a className="flex items-center gap-3 px-3 py-2 rounded-lg bg-primary text-white">
    <Icon className="w-5 h-5" />
    <span className="font-medium">Dashboard</span>
  </a>
  <a className="flex items-center gap-3 px-3 py-2 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors">
    <Icon className="w-5 h-5" />
    <span>Settings</span>
  </a>
</nav>
```

### 4. Layout Principles

**Grid Systems:**
```tsx
// Dashboard grid
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
  <StatCard />
  <StatCard />
  <StatCard />
  <StatCard />
</div>

// Content + Sidebar
<div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
  <main className="lg:col-span-2">Main Content</main>
  <aside className="lg:col-span-1">Sidebar</aside>
</div>
```

**Spacing Consistency:**
```tsx
// Page container
<div className="min-h-screen bg-gray-50">
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <h1 className="text-3xl font-bold text-gray-900 mb-8">Page Title</h1>

    <div className="space-y-6">
      <Section />
      <Section />
    </div>
  </div>
</div>
```

### 5. UX Best Practices

**Loading States:**
```tsx
// Skeleton loader
<div className="animate-pulse space-y-4">
  <div className="h-4 bg-gray-200 rounded w-3/4"></div>
  <div className="h-4 bg-gray-200 rounded w-1/2"></div>
</div>

// Spinner
<div className="flex items-center justify-center">
  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
</div>
```

**Empty States:**
```tsx
<div className="text-center py-12">
  <Icon className="w-16 h-16 text-gray-400 mx-auto mb-4" />
  <h3 className="text-lg font-medium text-gray-900 mb-2">No items yet</h3>
  <p className="text-gray-500 mb-6">Get started by creating your first item.</p>
  <button className="bg-primary text-white px-4 py-2 rounded-lg">
    Create Item
  </button>
</div>
```

**Error States:**
```tsx
<div className="bg-red-50 border border-red-200 rounded-lg p-4">
  <div className="flex gap-3">
    <AlertIcon className="w-5 h-5 text-red-600 flex-shrink-0" />
    <div>
      <h4 className="text-sm font-medium text-red-900">Error occurred</h4>
      <p className="text-sm text-red-700 mt-1">Description of the error.</p>
    </div>
  </div>
</div>
```

**Success Feedback:**
```tsx
// Toast notification
<div className="bg-green-50 border border-green-200 rounded-lg p-4 shadow-lg">
  <div className="flex items-center gap-3">
    <CheckIcon className="w-5 h-5 text-green-600" />
    <p className="text-sm font-medium text-green-900">Changes saved successfully!</p>
  </div>
</div>
```

### 6. Accessibility (A11y)

**Essential Practices:**
```tsx
// Color contrast - WCAG AA minimum
// Normal text: 4.5:1 ratio
// Large text: 3:1 ratio
// Check with tools like WebAIM Contrast Checker

// Keyboard navigation
<button className="focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 rounded-lg">
  Accessible Button
</button>

// Screen reader text
<button>
  <span className="sr-only">Close menu</span>
  <XIcon className="w-5 h-5" />
</button>

// ARIA labels
<button aria-label="Delete item" aria-describedby="delete-description">
  <TrashIcon />
</button>
<p id="delete-description" className="sr-only">
  This will permanently delete the item
</p>

// Semantic HTML
<nav aria-label="Main navigation">
  <ul role="list">
    <li><a href="/">Home</a></li>
  </ul>
</nav>
```

### 7. Responsive Design

**Mobile-First Approach:**
```tsx
// Start with mobile, enhance for larger screens
<div className="
  p-4 sm:p-6 lg:p-8
  text-sm sm:text-base
  grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3
">
  Content
</div>

// Hide/show based on screen size
<div className="hidden md:block">Desktop Only</div>
<div className="md:hidden">Mobile Only</div>

// Touch-friendly targets (min 44x44px)
<button className="min-h-[44px] min-w-[44px] p-3">
  <Icon />
</button>
```

### 8. Micro-interactions

**Smooth Transitions:**
```tsx
// Hover effects
<div className="transition-all duration-200 hover:scale-105 hover:shadow-lg">
  Card
</div>

// State transitions
<button className="transition-colors duration-200 bg-primary hover:bg-primary-600">
  Click me
</button>

// Smooth reveal
<div className="opacity-0 animate-fade-in">
  Content
</div>

// Add to tailwind.config.js:
animation: {
  'fade-in': 'fadeIn 0.3s ease-in-out',
}
keyframes: {
  fadeIn: {
    '0%': { opacity: '0', transform: 'translateY(10px)' },
    '100%': { opacity: '1', transform: 'translateY(0)' },
  }
}
```

## Design Decision Framework

### When Designing Without Specifications

**Ask These Questions:**

1. **Who is the user?**
   - Employee, Manager, Finance?
   - Technical level?
   - Frequency of use?

2. **What's the primary action?**
   - Make it obvious and accessible
   - Use primary button styling
   - Position prominently (top-right or bottom-right)

3. **What's the information hierarchy?**
   - Most important → Largest, boldest
   - Secondary → Medium weight
   - Tertiary → Smallest, lightest

4. **What's the expected flow?**
   - Linear (wizard) or non-linear (dashboard)?
   - Single task or multi-task?
   - Quick action or detailed form?

5. **What are the edge cases?**
   - Empty states
   - Loading states
   - Error states
   - Success states

### Design Patterns by Use Case

**Dashboard:**
```
- Stats cards in grid (4 columns on desktop)
- Charts/graphs with clear labels
- Recent activity list (max 5 items)
- Quick action buttons
- Minimal text, more visuals
```

**List View:**
```
- Search + filters at top
- Sortable columns
- Pagination or infinite scroll
- Bulk actions when needed
- Empty state with CTA
```

**Form:**
```
- Single column layout
- Logical grouping with spacing
- Inline validation
- Clear error messages
- Progress indicator for multi-step
- Save + Cancel always visible
```

**Detail Page:**
```
- Header with title + actions
- Tabbed sections if multiple categories
- Related items in sidebar
- Breadcrumb navigation
- Edit/Delete in top-right
```

## Modern Design Trends (2025-2026)

**Current Best Practices:**

1. **Minimalism** - Clean, uncluttered interfaces
2. **Rounded corners** - Softer feel (rounded-lg, rounded-xl)
3. **Subtle shadows** - Depth without heavy drop shadows
4. **Glass morphism** - Backdrop blur effects (when appropriate)
5. **Dark mode support** - System preference aware
6. **Fluid animations** - Smooth 60fps transitions
7. **Neumorphism (sparingly)** - Soft, extruded shapes
8. **Gradients (subtle)** - For backgrounds and accents
9. **Custom illustrations** - Empty states, errors
10. **Micro-interactions** - Feedback on every action

**Avoid:**
- ❌ Heavy skeuomorphism (realistic textures)
- ❌ Aggressive gradients
- ❌ Comic Sans or unprofessional fonts
- ❌ Too many colors (stick to palette)
- ❌ Cluttered layouts
- ❌ Tiny touch targets
- ❌ Low contrast text

## Project-Specific Guidelines

### ExpenseGo Design System

**Color Palette:**
```javascript
primary: Blue (#0ea5e9) - Travel, professional
success: Green - Approvals, completed
warning: Amber - Pending, needs attention
error: Red - Rejections, errors
neutral: Gray - UI elements
```

**Key Components:**
- **Travel Order Cards** - Show destination, dates, status, amount
- **Expense Items** - Receipt thumbnail, category, amount
- **Status Badges** - Color-coded (Draft, Submitted, Approved, etc.)
- **Stat Cards** - Large number + label + icon
- **Manager Dashboard** - Approval queue front and center
- **Finance View** - Tables with filters and export

**UX Priorities:**
1. Quick order creation (< 2 minutes)
2. Clear status visibility
3. Easy receipt upload
4. Fast approval workflow
5. Mobile-friendly (managers on the go)

## Examples

### Example 1: Stat Card Design

```tsx
// Beautiful, modern stat card
const StatCard = ({ title, value, icon: Icon, trend }) => (
  <div className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-lg transition-shadow">
    <div className="flex items-center justify-between mb-4">
      <div className="p-2 bg-primary-50 rounded-lg">
        <Icon className="w-6 h-6 text-primary-600" />
      </div>
      {trend && (
        <span className={`text-sm font-medium ${trend > 0 ? 'text-green-600' : 'text-red-600'}`}>
          {trend > 0 ? '↑' : '↓'} {Math.abs(trend)}%
        </span>
      )}
    </div>
    <p className="text-sm font-medium text-gray-600 mb-1">{title}</p>
    <p className="text-3xl font-bold text-gray-900">{value}</p>
  </div>
);
```

### Example 2: Status Badge

```tsx
const statusStyles = {
  DRAFT: 'bg-gray-100 text-gray-700 border-gray-200',
  SUBMITTED: 'bg-blue-50 text-blue-700 border-blue-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-green-50 text-green-700 border-green-200',
  CANCELLED: 'bg-red-50 text-red-700 border-red-200',
};

const StatusBadge = ({ status }) => (
  <span className={`
    inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border
    ${statusStyles[status]}
  `}>
    <span className="w-1.5 h-1.5 rounded-full bg-current" />
    {status}
  </span>
);
```

### Example 3: Empty State

```tsx
const EmptyState = () => (
  <div className="text-center py-16">
    <div className="inline-flex items-center justify-center w-20 h-20 bg-gray-100 rounded-full mb-6">
      <PlaneIcon className="w-10 h-10 text-gray-400" />
    </div>
    <h3 className="text-xl font-semibold text-gray-900 mb-2">
      No travel orders yet
    </h3>
    <p className="text-gray-500 mb-8 max-w-sm mx-auto">
      Get started by creating your first travel order for your next business trip.
    </p>
    <Link href="/travel-orders/new">
      <button className="bg-primary text-white hover:bg-primary-600 font-medium px-6 py-3 rounded-lg shadow-sm inline-flex items-center gap-2">
        <PlusIcon className="w-5 h-5" />
        Create Travel Order
      </button>
    </Link>
  </div>
);
```

### Example 4: Form with Validation

```tsx
const TravelOrderForm = () => {
  const [errors, setErrors] = useState({});

  return (
    <form className="space-y-6 max-w-2xl">
      {/* Destination */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          Destination *
        </label>
        <input
          type="text"
          className={`
            w-full px-3 py-2 border rounded-lg transition-colors
            ${errors.destination
              ? 'border-red-300 focus:ring-red-500 focus:border-red-500'
              : 'border-gray-300 focus:ring-primary-500 focus:border-primary-500'
            }
          `}
          placeholder="e.g., Munich, Germany"
        />
        {errors.destination && (
          <p className="text-sm text-red-600 mt-1 flex items-center gap-1">
            <AlertIcon className="w-4 h-4" />
            {errors.destination}
          </p>
        )}
      </div>

      {/* Date Range */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Start Date *
          </label>
          <input
            type="date"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            End Date *
          </label>
          <input
            type="date"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-3 pt-4 border-t border-gray-200">
        <button
          type="submit"
          className="bg-primary text-white hover:bg-primary-600 font-medium px-6 py-2.5 rounded-lg shadow-sm"
        >
          Save Travel Order
        </button>
        <button
          type="button"
          className="bg-white border border-gray-300 hover:bg-gray-50 font-medium px-6 py-2.5 rounded-lg"
        >
          Cancel
        </button>
      </div>
    </form>
  );
};
```

## Tools & Resources

**Design Inspiration:**
- [Dribbble](https://dribbble.com) - UI design inspiration
- [Behance](https://behance.net) - Full projects
- [Mobbin](https://mobbin.com) - Mobile app patterns
- [Land-book](https://land-book.com) - Landing pages

**Color Tools:**
- [Coolors](https://coolors.co) - Palette generator
- [Tailwind Colors](https://tailwindcss.com/docs/customizing-colors) - Pre-built palettes
- [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/) - Accessibility

**Icons:**
- [Heroicons](https://heroicons.com) - Tailwind's icon set
- [Lucide](https://lucide.dev) - Beautiful icons
- [Phosphor Icons](https://phosphoricons.com) - Flexible icon family

**Components:**
- [Headless UI](https://headlessui.com) - Accessible components
- [Radix UI](https://radix-ui.com) - Primitive components
- [shadcn/ui](https://ui.shadcn.com) - Beautiful component library

## Integration with ASDLC

### When to Apply Design Skill

1. **Feature Implementation** - No design provided
2. **UI Improvements** - Making existing UI better
3. **Design Reviews** - Reviewing visual aspects of PRs
4. **Design System** - Building component library
5. **Accessibility Audits** - Ensuring WCAG compliance

### Design Review Checklist

- [ ] Visual hierarchy is clear
- [ ] Colors follow palette and accessibility standards
- [ ] Typography is consistent and readable
- [ ] Spacing follows system (4px increments)
- [ ] Components are reusable
- [ ] Responsive on all screen sizes
- [ ] Loading/empty/error states designed
- [ ] Keyboard navigation works
- [ ] Hover/focus states present
- [ ] Matches overall app aesthetic

## Summary

**Remember:**
- ✅ Modern, minimal, clean
- ✅ User-first, not decoration-first
- ✅ Consistent spacing and colors
- ✅ Accessible to all users
- ✅ Responsive and mobile-friendly
- ✅ Provide clear feedback
- ✅ Design for edge cases
- ❌ Don't over-design
- ❌ Don't sacrifice UX for aesthetics
- ❌ Don't ignore accessibility

**When in doubt:**
Look at successful modern apps (Linear, Notion, Vercel) and follow their patterns. Simplicity and usability always win over complexity and decoration.
