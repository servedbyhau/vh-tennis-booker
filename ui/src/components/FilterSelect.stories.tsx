import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { FilterSelect } from "./FilterSelect";

const meta = {
  title: "Choices/FilterSelect",
  component: FilterSelect,
  args: {
    label: "Loại vé",
    items: [
      { id: "all", label: "Tất cả" },
      { id: "upcoming", label: "Sắp tới" },
      { id: "unsent", label: "Chưa gửi" },
      { id: "past", label: "Đã qua" },
      { id: "cancelled", label: "Đã hủy" },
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
