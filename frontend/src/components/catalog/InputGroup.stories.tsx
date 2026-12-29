import { Search } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "../ui/input-group";

export default { title: "UI/InputGroup", parameters: { layout: "centered" } };
export function SearchField() {
  return (
    <InputGroup>
      <InputGroupInput
        type="search"
        aria-label="Tìm giáo án"
        placeholder="Tìm giáo án…"
      />
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
    </InputGroup>
  );
}
