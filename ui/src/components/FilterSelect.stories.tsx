import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { FilterSelect } from "./FilterSelect";

const meta = {
  title: "Choices/FilterSelect",
  component: FilterSelect,
  args: {
    label: "Loại vé",
    items: [
      { id: "all", label: "Tất cả", count: 56 },
      { id: "upcoming", label: "Sắp tới", count: 6 },
      { id: "unsent", label: "Chưa gửi", count: 2 },
      { id: "past", label: "Đã qua", count: 50 },
      { id: "cancelled", label: "Đã hủy", count: 4 },
    ],
    selected: "upcoming",
    onChange: () => {},
  },
  render: function Render(args) {
    const [selected, setSelected] = useState(args.selected);
    return <FilterSelect {...args} selected={selected} onChange={setSelected} />;
  },
} satisfies Meta<typeof FilterSelect<string>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithCounts: Story = {};
export const Words: Story = {
  args: {
    label: "Môn",
    items: [
      { id: "all", label: "Mọi môn" },
      { id: "tennis", label: "Tennis" },
      { id: "pickleball", label: "Pickleball" },
    ],
    selected: "all",
  },
};
